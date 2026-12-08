import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  authResponseSchema,
  createdAccessTokenSchema,
  factListSchema,
  jobSchema,
} from '@jobhunt/shared';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDb } from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

const FORBIDDEN = 'This token can only read jobs and facts and add notes.';

describe('signing in with an access token (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let alice: Agent;
  let bob: Agent;
  let token: string;
  let tokenId: string;
  let jobId: string;

  const server = () => app.getHttpServer();
  const bearer = (value = token) => ({ authorization: `Bearer ${value}` });

  async function signedIn(email: string): Promise<Agent> {
    const agent = request.agent(server());
    await agent
      .post('/api/auth/register')
      .send({ email, password: 'correct horse battery' })
      .expect(201);
    return agent;
  }

  async function createToken(agent: Agent) {
    return createdAccessTokenSchema.parse(
      (await agent.post('/api/tokens').send({ name: 'Claude Code' }).expect(201)).body,
    );
  }

  beforeEach(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDb(prisma);
    alice = await signedIn('alice@example.com');
    bob = await signedIn('bob@example.com');
    ({ token, id: tokenId } = await createToken(alice));
    const job = await alice
      .post('/api/jobs')
      .send({ title: 'Flutter developer', company: 'Invented Co' })
      .expect(201);
    jobId = (job.body as { id: string }).id;
    // Invented fact: tests never hold the owner's real projects.
    await alice
      .post('/api/facts')
      .send({ project: 'Hotel Booking', statement: 'Built the booking screens in Flutter.' })
      .expect(201);
  });

  afterEach(async () => {
    await app.close();
  });

  it('a token reads me, jobs, a job and facts', async () => {
    const me = await request(server()).get('/api/auth/me').set(bearer()).expect(200);
    expect(authResponseSchema.parse(me.body).user.email).toBe('alice@example.com');

    const jobs = await request(server()).get('/api/jobs').set(bearer()).expect(200);
    expect(jobs.body).toHaveLength(1);
    const job = await request(server()).get(`/api/jobs/${jobId}`).set(bearer()).expect(200);
    expect(jobSchema.parse(job.body).title).toBe('Flutter developer');
    const facts = await request(server()).get('/api/facts').set(bearer()).expect(200);
    expect(factListSchema.parse(facts.body)).toHaveLength(1);
  });

  it('a token cannot reach any other route', async () => {
    const routes = [
      ['post', '/api/jobs'],
      ['patch', `/api/jobs/${jobId}`],
      ['delete', `/api/jobs/${jobId}`],
      ['post', `/api/jobs/${jobId}/extract`],
      ['post', `/api/jobs/${jobId}/match`],
      ['get', `/api/jobs/${jobId}/messages`],
      ['post', '/api/facts'],
      ['get', '/api/tokens'],
      ['post', '/api/tokens'],
      ['delete', `/api/tokens/${tokenId}`],
    ] as const;
    for (const [method, path] of routes) {
      const res = await request(server())[method](path).set(bearer()).send({ name: 'x' });
      expect({ path, status: res.status }).toEqual({ path, status: 403 });
      expect(res.body.message).toBe(FORBIDDEN);
    }
    expect(await prisma.job.count()).toBe(1);
    expect(await prisma.accessToken.count({ where: { revokedAt: null } })).toBe(1);
  });

  it('a revoked or unknown token is 401', async () => {
    await request(server()).get('/api/jobs').set(bearer('jh_not-a-real-token')).expect(401);
    await request(server()).get('/api/jobs').set(bearer('not-even-jh')).expect(401);

    await alice.delete(`/api/tokens/${tokenId}`).expect(204);
    await request(server()).get('/api/jobs').set(bearer()).expect(401);
  });

  it("another user's job through a token is 404", async () => {
    const bobsJob = await bob
      .post('/api/jobs')
      .send({ title: 'Go developer', company: 'Other Co' })
      .expect(201);
    await request(server())
      .get(`/api/jobs/${(bobsJob.body as { id: string }).id}`)
      .set(bearer())
      .expect(404);
  });

  it('the bearer header wins over a cookie', async () => {
    const bobs = await createToken(bob);
    const me = await alice.get('/api/auth/me').set(bearer(bobs.token)).expect(200);
    expect(authResponseSchema.parse(me.body).user.email).toBe('bob@example.com');
    // Alice's cookie does not unlock the routes a token may not reach.
    await alice
      .post('/api/jobs')
      .set(bearer(bobs.token))
      .send({ title: 'x', company: 'y' })
      .expect(403);
  });

  it('lastUsedAt is set on first use and not rewritten within a minute', async () => {
    const lastUsed = async () =>
      (await prisma.accessToken.findUniqueOrThrow({ where: { id: tokenId } })).lastUsedAt;
    expect(await lastUsed()).toBeNull();

    await request(server()).get('/api/jobs').set(bearer()).expect(200);
    const first = await lastUsed();
    expect(first).toBeInstanceOf(Date);

    await request(server()).get('/api/facts').set(bearer()).expect(200);
    expect(await lastUsed()).toEqual(first);
  });

  it('public routes ignore a bearer header', async () => {
    await request(server()).get('/api/health').set(bearer('jh_not-a-real-token')).expect(200);
  });
});
