import { createHash } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { accessTokenListSchema, createdAccessTokenSchema } from '@jobhunt/shared';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDb } from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

describe('access tokens (e2e)', () => {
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

  const create = async (agent: Agent, name = 'Claude Code') =>
    createdAccessTokenSchema.parse(
      (await agent.post('/api/tokens').send({ name }).expect(201)).body,
    );

  beforeEach(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDb(prisma);
    alice = await signedIn('alice@example.com');
    bob = await signedIn('bob@example.com');
  });

  afterEach(async () => {
    await app.close();
  });

  it('creates a token once, lists it without the secret, and revokes it', async () => {
    const created = await create(alice);
    expect(created.token).toMatch(/^jh_[A-Za-z0-9_-]{43}$/);
    expect(created.prefix).toBe(created.token.slice(3, 11));
    expect(created.name).toBe('Claude Code');

    const list = accessTokenListSchema.parse((await alice.get('/api/tokens').expect(200)).body);
    expect(list).toEqual([expect.objectContaining({ id: created.id, lastUsedAt: null })]);
    expect(JSON.stringify(list)).not.toContain(created.token);
    expect(JSON.stringify(list)).not.toContain('tokenHash');

    await alice.delete(`/api/tokens/${created.id}`).expect(204);
    expect((await alice.get('/api/tokens').expect(200)).body).toEqual([]);
  });

  it('lists the newest token first', async () => {
    const first = await create(alice, 'Laptop');
    const second = await create(alice, 'Desktop');
    const list = accessTokenListSchema.parse((await alice.get('/api/tokens').expect(200)).body);
    expect(list.map((token) => token.id)).toEqual([second.id, first.id]);
  });

  it("another user's token is 404 to revoke and never listed", async () => {
    const created = await create(alice);
    expect((await bob.get('/api/tokens').expect(200)).body).toEqual([]);
    await bob.delete(`/api/tokens/${created.id}`).expect(404);
    await alice.delete(`/api/tokens/${created.id}`).expect(204);
    await alice.delete(`/api/tokens/${created.id}`).expect(404); // already revoked
  });

  it('an eleventh active token is refused', async () => {
    const tokens = [];
    for (let i = 0; i < 10; i++) tokens.push(await create(alice, `Token ${i}`));
    const refused = await alice.post('/api/tokens').send({ name: 'One more' }).expect(400);
    expect(refused.body.message).toEqual(['You can have at most 10 tokens. Revoke one first.']);

    await alice.delete(`/api/tokens/${tokens[0].id}`).expect(204);
    await create(alice, 'One more');
  });

  it('a blank or 61-character name is 400', async () => {
    await alice.post('/api/tokens').send({ name: '  ' }).expect(400);
    await alice
      .post('/api/tokens')
      .send({ name: 'x'.repeat(61) })
      .expect(400);
  });

  it('stores only the hash', async () => {
    const created = await create(alice);
    const row = await prisma.accessToken.findUniqueOrThrow({ where: { id: created.id } });
    expect(row.tokenHash).toBe(createHash('sha256').update(created.token).digest('hex'));
    expect(JSON.stringify(row)).not.toContain(created.token);
  });

  it('needs a signed-in user', async () => {
    await request(app.getHttpServer()).get('/api/tokens').expect(401);
  });
});
