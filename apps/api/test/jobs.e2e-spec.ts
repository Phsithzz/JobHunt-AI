import type { NestExpressApplication } from '@nestjs/platform-express';
import { jobListSchema, jobSchema } from '@jobhunt/shared';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDb } from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

describe('jobs (e2e)', () => {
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

  const createJob = (agent: Agent, body: Record<string, unknown> = {}) =>
    agent.post('/api/jobs').send({ title: 'Junior Developer', company: 'Acme', ...body });

  beforeEach(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDb(prisma);
    alice = await signedIn('alice@example.com');
    bob = await signedIn('bob@example.com');
  });

  afterEach(async () => {
    await app.close();
  });

  it('requires authentication', async () => {
    await request(app.getHttpServer()).get('/api/jobs').expect(401);
  });

  it('creates a job with defaults', async () => {
    const res = await createJob(alice).expect(201);

    expect(res.body).toMatchObject({ status: 'SAVED', rawText: '', appliedAt: null });
    expect(res.body).not.toHaveProperty('userId');
    expect(() => jobSchema.parse(res.body)).not.toThrow();
  });

  it('rejects invalid input with 400', async () => {
    const salary = await createJob(alice, { salaryMin: 50000, salaryMax: 30000 }).expect(400);
    expect(salary.body.message.join(' ')).toContain('salaryMax');

    await createJob(alice, { sourceUrl: 'javascript:alert(1)' }).expect(400);
    await createJob(alice, { title: '' }).expect(400);
  });

  it("lists only the caller's jobs, most recently updated first", async () => {
    const first = await createJob(alice, { title: 'First' }).expect(201);
    await createJob(alice, { title: 'Second' }).expect(201);
    await createJob(bob, { title: 'Bob only' }).expect(201);
    await alice.patch(`/api/jobs/${first.body.id}`).send({ notes: 'touched' }).expect(200);

    const res = await alice.get('/api/jobs').expect(200);

    expect(jobListSchema.parse(res.body).map((job) => job.title)).toEqual(['First', 'Second']);
  });

  it('filters by status', async () => {
    await createJob(alice, { title: 'Saved one' }).expect(201);
    await createJob(alice, { title: 'Applied one', status: 'APPLIED' }).expect(201);

    const res = await alice.get('/api/jobs?status=APPLIED').expect(200);

    expect(res.body.map((job: { title: string }) => job.title)).toEqual(['Applied one']);
    await alice.get('/api/jobs?status=GHOSTED').expect(400);
  });

  it("another user's job is 404 for get, patch and delete", async () => {
    const { body: job } = await createJob(alice).expect(201);

    await bob.get(`/api/jobs/${job.id}`).expect(404);
    await bob.patch(`/api/jobs/${job.id}`).send({ title: 'Hijacked' }).expect(404);
    await bob.delete(`/api/jobs/${job.id}`).expect(404);

    const stillThere = await alice.get(`/api/jobs/${job.id}`).expect(200);
    expect(stillThere.body.title).toBe('Junior Developer');
  });

  it('GET /api/jobs/not-a-real-id is 404, not 500', async () => {
    const res = await alice.get('/api/jobs/not-a-real-id').expect(404);
    expect(res.body.message).toBe('Job not found');
  });

  it('moving out of SAVED sets appliedAt once', async () => {
    const { body: job } = await createJob(alice).expect(201);

    const applied = await alice
      .patch(`/api/jobs/${job.id}`)
      .send({ status: 'APPLIED' })
      .expect(200);
    expect(applied.body.appliedAt).not.toBeNull();

    const interview = await alice
      .patch(`/api/jobs/${job.id}`)
      .send({ status: 'INTERVIEW' })
      .expect(200);
    expect(interview.body.appliedAt).toBe(applied.body.appliedAt);
  });

  it('creating a job that is already APPLIED records appliedAt', async () => {
    const res = await createJob(alice, { status: 'APPLIED' }).expect(201);
    expect(res.body.appliedAt).not.toBeNull();
  });

  it('PATCH can clear optional fields with null', async () => {
    const { body: job } = await createJob(alice, {
      notes: 'call on Monday',
      sourceUrl: 'https://jobs.example.com/1',
    }).expect(201);

    const res = await alice
      .patch(`/api/jobs/${job.id}`)
      .send({ notes: null, sourceUrl: null })
      .expect(200);

    expect(res.body).toMatchObject({ notes: null, sourceUrl: null });
  });

  it('PATCH sets and clears the interview time', async () => {
    const { body: job } = await createJob(alice).expect(201);
    expect(job.interviewAt).toBeNull();

    const set = await alice
      .patch(`/api/jobs/${job.id}`)
      .send({ interviewAt: '2026-12-09T10:00:00+07:00' })
      .expect(200);
    expect(set.body.interviewAt).toBe('2026-12-09T03:00:00.000Z');
    expect(jobSchema.parse(set.body).interviewAt).toBe('2026-12-09T03:00:00.000Z');

    const cleared = await alice
      .patch(`/api/jobs/${job.id}`)
      .send({ interviewAt: null })
      .expect(200);
    expect(cleared.body.interviewAt).toBeNull();
  });

  it('PATCH rejects an interview time that is not a date', async () => {
    const { body: job } = await createJob(alice).expect(201);
    await alice.patch(`/api/jobs/${job.id}`).send({ interviewAt: 'tomorrow' }).expect(400);
  });

  it('changing interviewAt resets the reminder marks', async () => {
    const { body: job } = await createJob(alice).expect(201);
    const first = '2026-12-09T03:00:00.000Z';
    await alice.patch(`/api/jobs/${job.id}`).send({ interviewAt: first }).expect(200);
    const sent = new Date('2026-12-08T03:00:00Z');
    const marks = () =>
      prisma.job.findUniqueOrThrow({
        where: { id: job.id },
        select: { remindedDayAt: true, remindedHourAt: true },
      });
    const markSent = () =>
      prisma.job.update({
        where: { id: job.id },
        data: { remindedDayAt: sent, remindedHourAt: sent },
      });

    // The web form sends every field on each save: saving the notes must not re-arm reminders.
    await markSent();
    await alice
      .patch(`/api/jobs/${job.id}`)
      .send({ interviewAt: '2026-12-09T10:00:00+07:00', notes: 'bring the portfolio' })
      .expect(200);
    expect(await marks()).toEqual({ remindedDayAt: sent, remindedHourAt: sent });

    await alice
      .patch(`/api/jobs/${job.id}`)
      .send({ interviewAt: '2026-12-10T03:00:00.000Z' })
      .expect(200);
    expect(await marks()).toEqual({ remindedDayAt: null, remindedHourAt: null });

    await markSent();
    await alice.patch(`/api/jobs/${job.id}`).send({ interviewAt: null }).expect(200);
    expect(await marks()).toEqual({ remindedDayAt: null, remindedHourAt: null });
  });

  it('PATCH with an empty body is 400', async () => {
    const { body: job } = await createJob(alice).expect(201);
    await alice.patch(`/api/jobs/${job.id}`).send({}).expect(400);
  });

  it('PATCH rejects a salaryMin above the stored salaryMax', async () => {
    const { body: job } = await createJob(alice, { salaryMin: 20000, salaryMax: 30000 }).expect(
      201,
    );

    const res = await alice.patch(`/api/jobs/${job.id}`).send({ salaryMin: 40000 }).expect(400);

    expect(res.body.message.join(' ')).toContain('salaryMax');
  });

  it('DELETE returns 204 and the job is gone', async () => {
    const { body: job } = await createJob(alice).expect(201);

    await alice.delete(`/api/jobs/${job.id}`).expect(204);

    await alice.get(`/api/jobs/${job.id}`).expect(404);
  });

  describe('paste-only jobs', () => {
    const POST =
      'Junior Flutter developer wanted at Acme. Dart, Git and GetX. Bangkok office, 25,000-37,000 THB.';

    it('creates a job from a pasted post alone, queued for analysis', async () => {
      const res = await alice.post('/api/jobs').send({ rawText: POST }).expect(201);

      expect(res.body).toMatchObject({ title: null, company: null, extractionStatus: 'QUEUED' });
      expect(() => jobSchema.parse(res.body)).not.toThrow();
    });

    it('a job created without a post is not queued', async () => {
      const res = await createJob(alice).expect(201);
      expect(res.body.extractionStatus).toBe('NONE');
    });

    it('rejects a post shorter than 50 characters with no title', async () => {
      const res = await alice.post('/api/jobs').send({ rawText: 'Flutter dev' }).expect(400);
      expect(res.body.message.join(' ')).toContain('rawText');
    });

    it('PATCH cannot clear the title of a job without a post', async () => {
      const { body: job } = await createJob(alice).expect(201);
      await alice.patch(`/api/jobs/${job.id}`).send({ title: null }).expect(400);
    });

    it('PATCH can clear the title when the job has a post', async () => {
      const { body: job } = await createJob(alice, { rawText: POST }).expect(201);

      const res = await alice.patch(`/api/jobs/${job.id}`).send({ title: null }).expect(200);

      expect(res.body.title).toBeNull();
    });
  });
});
