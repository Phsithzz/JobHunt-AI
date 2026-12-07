import type { NestExpressApplication } from '@nestjs/platform-express';
import { factListSchema, factSchema } from '@jobhunt/shared';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDb } from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

// Invented facts: tests never hold the owner's real projects.
const fact = {
  project: 'Hotel Booking',
  statement: 'Wrote 40 Jest and Supertest tests for the booking API.',
  source: 'github.com/example/hotel-booking',
  tags: ['Jest', 'Supertest'],
};

describe('facts (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let alice: Agent;
  let bob: Agent;

  async function signedIn(email: string): Promise<Agent> {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/auth/register')
      .send({ email, password: 'correct horse battery' })
      .expect(201);
    return agent;
  }

  const changedAt = async (email: string) =>
    (await prisma.user.findUniqueOrThrow({ where: { email } })).factsChangedAt;

  beforeEach(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDb(prisma);
    alice = await signedIn('alice@example.com');
    bob = await signedIn('bob@example.com');
  });

  afterEach(async () => {
    await app.close();
  });

  it('creates, lists by project, updates and deletes a fact', async () => {
    const created = await alice.post('/api/facts').send(fact).expect(201);
    expect(factSchema.parse(created.body)).toMatchObject(fact);
    expect(created.body).not.toHaveProperty('userId');
    await alice
      .post('/api/facts')
      .send({ project: 'Chat App', statement: 'Built a Socket.IO chat.' })
      .expect(201);
    const newer = await alice
      .post('/api/facts')
      .send({ project: 'Hotel Booking', statement: 'Added Stripe test payments.' })
      .expect(201);

    const list = factListSchema.parse((await alice.get('/api/facts').expect(200)).body);
    expect(list.map((item) => item.statement)).toEqual([
      'Built a Socket.IO chat.',
      'Added Stripe test payments.', // newest first inside a project
      fact.statement,
    ]);

    const updated = await alice
      .patch(`/api/facts/${created.body.id}`)
      .send({ statement: 'Wrote 45 Jest tests.' })
      .expect(200);
    // Editing one field keeps the others.
    expect(updated.body).toMatchObject({ statement: 'Wrote 45 Jest tests.', tags: fact.tags });
    expect(updated.body.source).toBe(fact.source);

    await alice.delete(`/api/facts/${newer.body.id}`).expect(204);
    const after = (await alice.get('/api/facts').expect(200)).body as unknown[];
    expect(after).toHaveLength(2);
  });

  it('rejects invalid input with 400', async () => {
    await alice.post('/api/facts').send({ project: 'App', statement: '' }).expect(400);
    await alice.post('/api/facts').send({ statement: 'No project.' }).expect(400);
    const created = await alice.post('/api/facts').send(fact).expect(201);
    await alice.patch(`/api/facts/${created.body.id}`).send({}).expect(400);
  });

  it("another user's fact is 404 for patch and delete, and not listed", async () => {
    const created = await alice.post('/api/facts').send(fact).expect(201);

    await bob.patch(`/api/facts/${created.body.id}`).send({ statement: 'Mine now.' }).expect(404);
    await bob.delete(`/api/facts/${created.body.id}`).expect(404);
    await bob.patch('/api/facts/missing').send({ statement: 'x' }).expect(404);
    expect((await bob.get('/api/facts').expect(200)).body).toEqual([]);
    expect((await alice.get('/api/facts').expect(200)).body[0].statement).toBe(fact.statement);
  });

  it('every write moves factsChangedAt forward', async () => {
    expect(await changedAt('alice@example.com')).toBeNull();

    const created = await alice.post('/api/facts').send(fact).expect(201);
    const afterCreate = await changedAt('alice@example.com');
    expect(afterCreate).toBeInstanceOf(Date);

    await alice
      .patch(`/api/facts/${created.body.id}`)
      .send({ tags: ['Jest'] })
      .expect(200);
    const afterUpdate = await changedAt('alice@example.com');
    expect(afterUpdate!.getTime()).toBeGreaterThanOrEqual(afterCreate!.getTime());

    await alice.delete(`/api/facts/${created.body.id}`).expect(204);
    const afterDelete = await changedAt('alice@example.com');
    expect(afterDelete!.getTime()).toBeGreaterThanOrEqual(afterUpdate!.getTime());
    expect(afterDelete).not.toEqual(afterCreate);

    // A refused write changes nothing.
    await bob.delete(`/api/facts/${created.body.id}`).expect(404);
    expect(await changedAt('bob@example.com')).toBeNull();
  });

  it('requires authentication', async () => {
    const server = app.getHttpServer();
    await request(server).get('/api/facts').expect(401);
    await request(server).post('/api/facts').send(fact).expect(401);
  });
});
