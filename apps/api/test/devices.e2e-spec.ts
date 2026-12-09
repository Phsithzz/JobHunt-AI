import type { NestExpressApplication } from '@nestjs/platform-express';
import { createdAccessTokenSchema } from '@jobhunt/shared';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDb } from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

describe('phones registered for push (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let alice: Agent;
  let bob: Agent;
  let aliceId: string;
  let bobId: string;

  const server = () => app.getHttpServer();

  async function signedIn(email: string): Promise<[Agent, string]> {
    const agent = request.agent(server());
    const res = await agent
      .post('/api/auth/register')
      .send({ email, password: 'correct horse battery' })
      .expect(201);
    return [agent, (res.body as { user: { id: string } }).user.id];
  }

  const tokensOf = async (userId: string) =>
    (
      await prisma.deviceToken.findMany({
        where: { userId },
        orderBy: { token: 'asc' },
        select: { token: true },
      })
    ).map((row) => row.token);

  beforeEach(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDb(prisma);
    [alice, aliceId] = await signedIn('alice@example.com');
    [bob, bobId] = await signedIn('bob@example.com');
  });

  afterEach(async () => {
    await app.close();
  });

  it('a signed-in user registers a phone', async () => {
    await alice.put('/api/devices').send({ token: 'fcm-token-a' }).expect(204);
    expect(await tokensOf(aliceId)).toEqual(['fcm-token-a']);
  });

  it('registering again keeps one row', async () => {
    await alice.put('/api/devices').send({ token: 'fcm-token-a' }).expect(204);
    await alice.put('/api/devices').send({ token: 'fcm-token-a' }).expect(204);
    expect(await prisma.deviceToken.count()).toBe(1);
  });

  it('registering a token another user had moves it', async () => {
    await alice.put('/api/devices').send({ token: 'fcm-token-a' }).expect(204);
    await bob.put('/api/devices').send({ token: 'fcm-token-a' }).expect(204);
    expect(await tokensOf(aliceId)).toEqual([]);
    expect(await tokensOf(bobId)).toEqual(['fcm-token-a']);
  });

  it('only the newest ten phones are kept', async () => {
    for (let i = 0; i <= 10; i++) {
      await alice
        .put('/api/devices')
        .send({ token: `fcm-token-${i}` })
        .expect(204);
    }
    const kept = await tokensOf(aliceId);
    expect(kept).toHaveLength(10);
    expect(kept).not.toContain('fcm-token-0');
    expect(kept).toContain('fcm-token-10');
  });

  it('a phone registered again counts as new', async () => {
    for (let i = 0; i < 10; i++) {
      await alice
        .put('/api/devices')
        .send({ token: `fcm-token-${i}` })
        .expect(204);
    }
    await alice.put('/api/devices').send({ token: 'fcm-token-0' }).expect(204);
    await alice.put('/api/devices').send({ token: 'fcm-token-10' }).expect(204);
    const kept = await tokensOf(aliceId);
    expect(kept).toContain('fcm-token-0');
    expect(kept).not.toContain('fcm-token-1');
  });

  it('unregister removes only your own token', async () => {
    await alice.put('/api/devices').send({ token: 'fcm-token-a' }).expect(204);

    await bob.delete('/api/devices').send({ token: 'fcm-token-a' }).expect(204);
    expect(await tokensOf(aliceId)).toEqual(['fcm-token-a']);

    await alice.delete('/api/devices').send({ token: 'fcm-token-a' }).expect(204);
    expect(await tokensOf(aliceId)).toEqual([]);
  });

  it('unregistering a token that is not there is fine', async () => {
    await alice.delete('/api/devices').send({ token: 'fcm-token-never' }).expect(204);
  });

  it('signed out gets 401', async () => {
    await request(server()).put('/api/devices').send({ token: 'fcm-token-a' }).expect(401);
    await request(server()).delete('/api/devices').send({ token: 'fcm-token-a' }).expect(401);
  });

  it('an access token cannot register a phone', async () => {
    const { token } = createdAccessTokenSchema.parse(
      (await alice.post('/api/tokens').send({ name: 'Claude Code' }).expect(201)).body,
    );
    await request(server())
      .put('/api/devices')
      .set('authorization', `Bearer ${token}`)
      .send({ token: 'fcm-token-a' })
      .expect(403);
    expect(await prisma.deviceToken.count()).toBe(0);
  });

  it('an empty token is rejected', async () => {
    await alice.put('/api/devices').send({ token: '  ' }).expect(400);
    await alice.put('/api/devices').send({}).expect(400);
  });
});
