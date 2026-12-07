import type { NestExpressApplication } from '@nestjs/platform-express';
import { jobSchema, type JobExtraction } from '@jobhunt/shared';
import request from 'supertest';
import { AiWorker } from '../src/jobs/ai-worker/ai.worker';
import { GpuGate } from '../src/llm/gpu-gate';
import { LlmInvalidOutputError, LlmUnavailableError } from '../src/llm/llm-errors';
import type { LlmProvider } from '../src/llm/llm-provider';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, fakeLlm, resetDb } from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

/** Polls a condition that becomes true after some awaits elsewhere (up to 2 s). */
async function waitFor(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise((r) => setTimeout(r, 10));
  if (!condition()) throw new Error('condition never became true');
}

const POST =
  'Junior Front end developer (Flutter) at WATAWASTE. ฿25,000 – ฿37,000 per month. Dart, Git, GetX.';

const EXTRACTION: JobExtraction = {
  title: 'Junior Front end developer (Flutter)',
  company: 'WATAWASTE COMPANY LIMITED',
  seniority: 'junior',
  employmentType: 'full-time',
  yearsOfExperienceMin: null,
  yearsOfExperienceMax: null,
  salary: { min: 25000, max: 37000, currency: 'THB', period: 'month' },
  location: 'Bangkok',
  workMode: 'unknown',
  requiredSkills: ['Flutter', 'Dart', 'Git'],
  preferredSkills: [],
};

describe('job extraction (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let worker: AiWorker;
  let alice: Agent;

  async function start(llm: LlmProvider) {
    ({ app, prisma } = await createTestApp({ llm }));
    await resetDb(prisma);
    worker = app.get(AiWorker);
    alice = request.agent(app.getHttpServer());
    await alice
      .post('/api/auth/register')
      .send({ email: 'alice@example.com', password: 'correct horse battery' })
      .expect(201);
  }

  const paste = (rawText = POST, extra: Record<string, unknown> = {}) =>
    alice
      .post('/api/jobs')
      .send({ rawText, ...extra })
      .expect(201)
      .then((res) => res.body as { id: string });

  afterEach(async () => {
    await app?.close();
  });

  it('runOnce turns a pasted job into a DONE job with the fields filled', async () => {
    await start(fakeLlm(EXTRACTION));
    const { id } = await paste();

    await expect(worker.runOnce()).resolves.toBe(true);

    const res = await alice.get(`/api/jobs/${id}`).expect(200);
    const job = jobSchema.parse(res.body);
    expect(job).toMatchObject({
      extractionStatus: 'DONE',
      title: 'Junior Front end developer (Flutter)',
      company: 'WATAWASTE COMPANY LIMITED',
      salaryMin: 25000,
      salaryMax: 37000,
      extractionError: null,
      extractionStale: false,
    });
    expect(job.extraction).toEqual(EXTRACTION);
    expect(job.extractedAt).not.toBeNull();
  });

  it('runOnce returns false when nothing is queued', async () => {
    await start(fakeLlm(EXTRACTION));
    await expect(worker.runOnce()).resolves.toBe(false);
  });

  it('takes the oldest queued task first', async () => {
    const llm = fakeLlm(EXTRACTION);
    await start(llm);
    const newer = `${POST} Posted today.`;
    const older = `${POST} Posted last week.`;
    await paste(newer);
    const { id } = await paste(older);
    await prisma.job.update({
      where: { id },
      data: { extractionQueuedAt: new Date(Date.now() - 60_000) },
    });

    await worker.runOnce();

    expect(llm.calls).toEqual([older]);
  });

  it('a second claim of the same job gets nothing', async () => {
    const llm = fakeLlm(EXTRACTION);
    await start(llm);
    await paste();

    const results = await Promise.all([worker.runOnce(), worker.runOnce()]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(llm.calls).toHaveLength(1);
    expect(await prisma.llmCall.count()).toBe(1);
  });

  it('records an LlmCall with tokens and duration', async () => {
    await start(fakeLlm(EXTRACTION));
    const { id } = await paste();

    await worker.runOnce();

    const call = await prisma.llmCall.findFirstOrThrow();
    expect(call).toMatchObject({
      jobId: id,
      purpose: 'job-extraction',
      model: 'fake-model',
      promptTokens: 812,
      outputTokens: 205,
      durationMs: 1234,
      outcome: 'ok',
      error: null,
    });
  });

  it('invalid output marks the job FAILED with the shape message', async () => {
    await start(fakeLlm(new LlmInvalidOutputError('bad json', '{"title": 4')));
    const { id } = await paste();

    await worker.runOnce();

    const res = await alice.get(`/api/jobs/${id}`).expect(200);
    expect(res.body).toMatchObject({
      extractionStatus: 'FAILED',
      extractionError: 'The AI returned data in an unexpected shape. Try again.',
      title: null,
    });
    const call = await prisma.llmCall.findFirstOrThrow();
    expect(call.outcome).toBe('invalid-output');
    expect(call.error).toContain('bad json');
  });

  it('a job deleted while RUNNING is dropped without throwing', async () => {
    let jobId = '';
    await start(
      fakeLlm(async () => {
        await prisma.job.delete({ where: { id: jobId } });
        return EXTRACTION;
      }),
    );
    ({ id: jobId } = await paste());

    await expect(worker.runOnce()).resolves.toBe(true);

    expect(await prisma.job.count()).toBe(0);
    expect((await prisma.llmCall.findFirstOrThrow()).jobId).toBeNull();
  });

  it('keeps a title the user typed while the analysis was running', async () => {
    let jobId = '';
    await start(
      fakeLlm(async () => {
        await alice.patch(`/api/jobs/${jobId}`).send({ title: 'My own title' }).expect(200);
        return EXTRACTION;
      }),
    );
    ({ id: jobId } = await paste());

    await worker.runOnce();

    const res = await alice.get(`/api/jobs/${jobId}`).expect(200);
    expect(res.body).toMatchObject({
      extractionStatus: 'DONE',
      title: 'My own title',
      company: 'WATAWASTE COMPANY LIMITED',
    });
  });

  it('startup puts RUNNING jobs back in the queue', async () => {
    await start(fakeLlm(EXTRACTION));
    const { id } = await paste();
    await prisma.job.update({ where: { id }, data: { extractionStatus: 'RUNNING' } });

    await worker.onApplicationBootstrap();

    expect((await prisma.job.findUniqueOrThrow({ where: { id } })).extractionStatus).toBe('QUEUED');
  });

  it('claims nothing while a chat is active and continues when it ends', async () => {
    await start(fakeLlm(EXTRACTION));
    const gate = app.get(GpuGate);
    const { id } = await paste();

    gate.chatStarted();
    await expect(worker.runOnce()).resolves.toBe(false);
    expect((await prisma.job.findUniqueOrThrow({ where: { id } })).extractionStatus).toBe('QUEUED');

    gate.chatEnded();
    await expect(worker.runOnce()).resolves.toBe(true);
    expect((await prisma.job.findUniqueOrThrow({ where: { id } })).extractionStatus).toBe('DONE');
  });

  it('running is true only while a job is being analysed', async () => {
    let finish!: () => void;
    const answered = new Promise<void>((resolve) => (finish = resolve));
    await start(fakeLlm(() => answered.then(() => EXTRACTION)));
    await paste();
    expect(worker.running).toBe(false);

    const run = worker.runOnce();
    await waitFor(() => worker.running);
    finish();
    await run;
    expect(worker.running).toBe(false);
  });

  describe('POST /api/jobs/:id/extract', () => {
    it('queues a job and returns 202', async () => {
      await start(fakeLlm(EXTRACTION));
      const { id } = await paste();
      await worker.runOnce();

      const res = await alice.post(`/api/jobs/${id}/extract`).expect(202);

      expect(res.body).toMatchObject({ id, extractionStatus: 'QUEUED', extractionError: null });
    });

    it('is a no-op 202 while the job is already queued', async () => {
      await start(fakeLlm(EXTRACTION));
      const { id } = await paste();
      const before = await prisma.job.findUniqueOrThrow({ where: { id } });

      const res = await alice.post(`/api/jobs/${id}/extract`).expect(202);

      expect(res.body.extractionStatus).toBe('QUEUED');
      const after = await prisma.job.findUniqueOrThrow({ where: { id } });
      expect(after.extractionQueuedAt).toEqual(before.extractionQueuedAt);
    });

    it('is 400 for a job without a post', async () => {
      await start(fakeLlm(EXTRACTION));
      const { body: job } = await alice
        .post('/api/jobs')
        .send({ title: 'Dev', company: 'Acme' })
        .expect(201);

      await alice.post(`/api/jobs/${job.id}/extract`).expect(400);
    });

    it("is 404 for another user's job", async () => {
      await start(fakeLlm(EXTRACTION));
      const { id } = await paste();
      const bob = request.agent(app.getHttpServer());
      await bob
        .post('/api/auth/register')
        .send({ email: 'bob@example.com', password: 'correct horse battery' })
        .expect(201);

      await bob.post(`/api/jobs/${id}/extract`).expect(404);
    });

    it('the 11th call within a minute is 429, and another user is not affected', async () => {
      await start(fakeLlm(EXTRACTION));
      const { id } = await paste();
      for (let i = 0; i < 10; i++) await alice.post(`/api/jobs/${id}/extract`).expect(202);

      await alice.post(`/api/jobs/${id}/extract`).expect(429);

      const bob = request.agent(app.getHttpServer());
      await bob
        .post('/api/auth/register')
        .send({ email: 'bob@example.com', password: 'correct horse battery' })
        .expect(201);
      const { body: bobJob } = await bob.post('/api/jobs').send({ rawText: POST }).expect(201);
      await bob.post(`/api/jobs/${bobJob.id}/extract`).expect(202);
    });
  });

  it('queued jobs fail with a clear message when Ollama is down, and can be retried', async () => {
    let ollamaUp = false;
    await start(
      fakeLlm(() => (ollamaUp ? EXTRACTION : new LlmUnavailableError('connect ECONNREFUSED'))),
    );
    const first = await paste();
    const second = await paste(`${POST} Second copy.`);

    await worker.runOnce();
    await worker.runOnce();

    for (const { id } of [first, second]) {
      const res = await alice.get(`/api/jobs/${id}`).expect(200);
      expect(res.body).toMatchObject({
        extractionStatus: 'FAILED',
        extractionError: 'The AI service is not reachable. Is Ollama running?',
      });
    }

    ollamaUp = true;
    await alice.post(`/api/jobs/${first.id}/extract`).expect(202);
    await worker.runOnce();

    const res = await alice.get(`/api/jobs/${first.id}`).expect(200);
    expect(res.body).toMatchObject({ extractionStatus: 'DONE', extractionError: null });
  });

  it('editing the post after DONE marks the analysis stale', async () => {
    await start(fakeLlm(EXTRACTION));
    const { id } = await paste();
    await worker.runOnce();

    await alice
      .patch(`/api/jobs/${id}`)
      .send({ rawText: `${POST} Edited.` })
      .expect(200);

    const res = await alice.get(`/api/jobs/${id}`).expect(200);
    expect(res.body.extractionStale).toBe(true);
  });
});
