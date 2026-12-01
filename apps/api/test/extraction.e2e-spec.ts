import type { NestExpressApplication } from '@nestjs/platform-express';
import { jobSchema, type JobExtraction } from '@jobhunt/shared';
import request from 'supertest';
import { ExtractionWorker } from '../src/jobs/extraction/extraction.worker';
import { LlmInvalidOutputError } from '../src/llm/llm-errors';
import type { LlmProvider } from '../src/llm/llm-provider';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, fakeLlm, resetDb } from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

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
  let worker: ExtractionWorker;
  let alice: Agent;

  async function start(llm: LlmProvider) {
    ({ app, prisma } = await createTestApp({ llm }));
    await resetDb(prisma);
    worker = app.get(ExtractionWorker);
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
