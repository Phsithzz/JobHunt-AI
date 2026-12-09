import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { ReminderWorker } from '../src/reminders/reminder.worker';
import { createTestApp, fakePush, resetDb, type FakePush } from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

const INTERVIEW = new Date('2026-12-09T03:00:00.000Z'); // Wed 9 Dec, 10:00 in Bangkok
const MIN = 60_000;
const HOUR = 60 * MIN;
const before = (ms: number) => new Date(INTERVIEW.getTime() - ms);

describe('interview reminders (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let push: FakePush;
  let worker: ReminderWorker;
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

  async function jobWithInterview(agent: Agent, at = INTERVIEW, status = 'INTERVIEW') {
    const { body } = await agent
      .post('/api/jobs')
      .send({ title: 'Flutter developer', company: 'Invented Co', status })
      .expect(201);
    const id = (body as { id: string }).id;
    await agent.patch(`/api/jobs/${id}`).send({ interviewAt: at.toISOString() }).expect(200);
    return id;
  }

  const phone = (agent: Agent, token: string) =>
    agent.put('/api/devices').send({ token }).expect(204);
  const titles = () => push.sent.map((s) => s.message.title);

  beforeEach(async () => {
    push = fakePush();
    ({ app, prisma } = await createTestApp({ push }));
    await resetDb(prisma);
    worker = app.get(ReminderWorker);
    alice = await signedIn('alice@example.com');
    bob = await signedIn('bob@example.com');
  });

  afterEach(async () => {
    await app.close();
  });

  it('sends the day reminder to every phone of the owner, once', async () => {
    const id = await jobWithInterview(alice);
    await phone(alice, 'fcm-token-a');
    await phone(alice, 'fcm-token-b');

    expect(await worker.runOnce(before(23 * HOUR))).toBe(1);
    expect(await worker.runOnce(before(22 * HOUR))).toBe(0);

    expect(push.sent).toHaveLength(1);
    expect([...push.sent[0].tokens].sort()).toEqual(['fcm-token-a', 'fcm-token-b']);
    expect(push.sent[0].message).toEqual({
      title: 'Interview on Wed 9 Dec, 10:00',
      body: 'Flutter developer at Invented Co',
      data: { jobId: id, kind: 'interview-day' },
    });
  });

  it('then the hour reminder, once', async () => {
    await jobWithInterview(alice);
    await phone(alice, 'fcm-token-a');

    await worker.runOnce(before(23 * HOUR));
    await worker.runOnce(before(50 * MIN));
    await worker.runOnce(before(40 * MIN));

    expect(titles()).toEqual(['Interview on Wed 9 Dec, 10:00', 'Interview in 1 hour']);
  });

  it('late start sends only the hour reminder', async () => {
    await jobWithInterview(alice);
    await phone(alice, 'fcm-token-a');

    await worker.runOnce(before(30 * MIN));
    await worker.runOnce(before(20 * MIN));

    expect(titles()).toEqual(['Interview in 1 hour']);
  });

  it('nothing after the interview starts', async () => {
    await jobWithInterview(alice);
    await phone(alice, 'fcm-token-a');

    expect(await worker.runOnce(before(-MIN))).toBe(0);
    expect(push.sent).toEqual([]);
  });

  it('a moved interview is reminded again', async () => {
    const id = await jobWithInterview(alice);
    await phone(alice, 'fcm-token-a');
    const now = before(23 * HOUR);
    await worker.runOnce(now);

    const moved = new Date(now.getTime() + 20 * HOUR);
    await alice.patch(`/api/jobs/${id}`).send({ interviewAt: moved.toISOString() }).expect(200);
    await worker.runOnce(now);

    expect(push.sent).toHaveLength(2);
    expect(push.sent[1].message.title).toMatch(/^Interview on /);
  });

  it('a cleared interview is not reminded', async () => {
    const id = await jobWithInterview(alice);
    await phone(alice, 'fcm-token-a');
    await alice.patch(`/api/jobs/${id}`).send({ interviewAt: null }).expect(200);

    expect(await worker.runOnce(before(23 * HOUR))).toBe(0);
    expect(push.sent).toEqual([]);
  });

  it('a failed send is retried next run', async () => {
    const id = await jobWithInterview(alice);
    await phone(alice, 'fcm-token-a');
    push.failNext = 1;

    expect(await worker.runOnce(before(23 * HOUR))).toBe(0);
    const row = await prisma.job.findUniqueOrThrow({ where: { id } });
    expect(row.remindedDayAt).toBeNull();

    expect(await worker.runOnce(before(23 * HOUR - MIN))).toBe(1);
    expect(titles()).toEqual(['Interview on Wed 9 Dec, 10:00']);
  });

  it('dead tokens are removed', async () => {
    await jobWithInterview(alice);
    await phone(alice, 'fcm-token-a');
    await phone(alice, 'fcm-token-b');
    push.deadTokens = ['fcm-token-a'];

    await worker.runOnce(before(23 * HOUR));

    const left = await prisma.deviceToken.findMany({ select: { token: true } });
    expect(left.map((row) => row.token)).toEqual(['fcm-token-b']);
  });

  it('no phone marks the reminder without sending', async () => {
    const id = await jobWithInterview(alice);

    expect(await worker.runOnce(before(23 * HOUR))).toBe(1);

    expect(push.sent).toEqual([]);
    const row = await prisma.job.findUniqueOrThrow({ where: { id } });
    expect(row.remindedDayAt).not.toBeNull();
  });

  it("other users' jobs are left alone", async () => {
    await jobWithInterview(alice);
    await phone(bob, 'fcm-token-bob');

    await worker.runOnce(before(23 * HOUR));

    expect(push.sent).toEqual([]);
  });

  it('a rejected job is still reminded', async () => {
    await jobWithInterview(alice, INTERVIEW, 'REJECTED');
    await phone(alice, 'fcm-token-a');

    await worker.runOnce(before(23 * HOUR));

    expect(titles()).toEqual(['Interview on Wed 9 Dec, 10:00']);
  });
});
