import type { NestExpressApplication } from '@nestjs/platform-express';
import { jobSchema, type Job, type JobExtraction } from '@jobhunt/shared';
import request from 'supertest';
import { AiWorker } from '../src/jobs/ai-worker/ai.worker';
import { GpuGate } from '../src/llm/gpu-gate';
import { LlmTimeoutError } from '../src/llm/llm-errors';
import type { LlmProvider } from '../src/llm/llm-provider';
import type { PrismaService } from '../src/prisma/prisma.service';
import {
  createTestApp,
  FAKE_MATCH_USAGE,
  fakeLlm,
  resetDb,
  type FakeMatch,
} from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

const POST =
  'Junior Flutter developer at an invented company. Flutter, Dart and Git required; Docker is a plus.';

const EXTRACTION: JobExtraction = {
  title: 'Junior Flutter developer',
  company: 'Invented Co',
  seniority: 'junior',
  employmentType: 'full-time',
  yearsOfExperienceMin: null,
  yearsOfExperienceMax: null,
  salary: { min: null, max: null, currency: null, period: null },
  location: null,
  workMode: 'unknown',
  requiredSkills: ['Flutter', 'Dart', 'Git'],
  preferredSkills: ['Docker'],
};

// Invented facts: tests never hold the owner's real projects.
const FLUTTER_FACT = {
  project: 'Hotel Booking',
  statement: 'Built the booking screens in Flutter.',
  tags: ['Flutter', 'Dart'],
};
const GIT_FACT = {
  project: 'Chat App',
  statement: 'Reviewed pull requests on GitHub.',
  tags: ['Git'],
};

describe('job matching (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let worker: AiWorker;
  let alice: Agent;
  let llm: ReturnType<typeof fakeLlm>;

  async function signedIn(email: string): Promise<Agent> {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/auth/register')
      .send({ email, password: 'correct horse battery' })
      .expect(201);
    return agent;
  }

  async function start(match: FakeMatch, extraction: JobExtraction = EXTRACTION) {
    llm = fakeLlm(extraction, undefined, match);
    ({ app, prisma } = await createTestApp({ llm: llm as LlmProvider }));
    await resetDb(prisma);
    worker = app.get(AiWorker);
    alice = await signedIn('alice@example.com');
  }

  /** A job whose post the (fake) model has analysed. */
  async function analysedJob(agent: Agent = alice, rawText = POST): Promise<string> {
    const { body } = await agent.post('/api/jobs').send({ rawText }).expect(201);
    await worker.runOnce();
    return (body as Job).id;
  }

  const addFact = (fact: Record<string, unknown>, agent: Agent = alice) =>
    agent
      .post('/api/facts')
      .send(fact)
      .expect(201)
      .then((res) => res.body as { id: string });

  const getJob = async (id: string) => jobSchema.parse((await alice.get(`/api/jobs/${id}`)).body);

  /** Labels in the prompt follow selection order, so read them back from what the model saw. */
  function labelOf(statement: string): string {
    const prompt = llm.matchCalls
      .at(-1)!
      .map((message) => message.content)
      .join('\n');
    const line = prompt.split('\n').find((text) => text.includes(statement));
    return /^\[(F\d+)\]/.exec(line ?? '')![1];
  }

  afterEach(async () => {
    await app?.close();
  });

  it('refuses with 400 without an analysis, without skills, and without facts', async () => {
    await start({ verdicts: [] }, { ...EXTRACTION, requiredSkills: [' '], preferredSkills: [] });
    const message = async (id: string) =>
      (await alice.post(`/api/jobs/${id}/match`).expect(400)).body.message;

    const { body: plain } = await alice
      .post('/api/jobs')
      .send({ title: 'Dev', company: 'Acme' })
      .expect(201);
    await addFact(FLUTTER_FACT);
    expect(await message(plain.id)).toEqual(['Analyse the post first.']);

    const noSkills = await analysedJob();
    expect(await message(noSkills)).toEqual(['The analysis found no skills to match.']);

    const bob = await signedIn('bob@example.com');
    await bob.post(`/api/jobs/${noSkills}/match`).expect(404);
  });

  it('refuses with 400 when the user has no facts', async () => {
    await start({ verdicts: [] });
    const id = await analysedJob();

    const res = await alice.post(`/api/jobs/${id}/match`).expect(400);

    expect(res.body.message).toEqual(['Add some facts about your projects first.']);
    expect((await getJob(id)).matchStatus).toBe('NONE');
  });

  it('queues with 202 and a second request changes nothing', async () => {
    await start({ verdicts: [] });
    const id = await analysedJob();
    await addFact(FLUTTER_FACT);

    const first = await alice.post(`/api/jobs/${id}/match`).expect(202);
    expect(first.body).toMatchObject({ matchStatus: 'QUEUED', matchError: null });
    const queuedAt = (await prisma.job.findUniqueOrThrow({ where: { id } })).matchQueuedAt;

    const second = await alice.post(`/api/jobs/${id}/match`).expect(202);
    expect(second.body.matchStatus).toBe('QUEUED');
    expect((await prisma.job.findUniqueOrThrow({ where: { id } })).matchQueuedAt).toEqual(queuedAt);
  });

  it('runs a match: verdicts become fact ids, score and an LlmCall with purpose job-match', async () => {
    await start((messages) => {
      const prompt = messages.map((message) => message.content).join('\n');
      const label = (text: string) =>
        /^\[(F\d+)\]/.exec(prompt.split('\n').find((line) => line.includes(text))!)![1];
      return {
        verdicts: [
          { skill: 'S1', facts: [label('booking screens')], reason: 'Built screens in Flutter.' },
          { skill: 'S2', facts: [label('booking screens')], reason: 'Flutter means Dart.' },
          { skill: 'S3', facts: [label('pull requests')], reason: 'Used GitHub.' },
          { skill: 'S4', facts: [], reason: 'No fact mentions Docker.' },
        ],
      };
    });
    const id = await analysedJob();
    const flutter = await addFact(FLUTTER_FACT);
    const git = await addFact(GIT_FACT);
    await alice.post(`/api/jobs/${id}/match`).expect(202);

    await expect(worker.runOnce()).resolves.toBe(true);

    const job = await getJob(id);
    expect(job.matchStatus).toBe('DONE');
    expect(job.matchStale).toBe(false);
    expect(job.match).toEqual({
      score: 86, // round(100 × (2×3 + 0) / (2×3 + 1))
      required: { matched: 3, total: 3 },
      preferred: { matched: 0, total: 1 },
      skills: [
        {
          skill: 'Flutter',
          kind: 'required',
          factIds: [flutter.id],
          reason: 'Built screens in Flutter.',
        },
        { skill: 'Dart', kind: 'required', factIds: [flutter.id], reason: 'Flutter means Dart.' },
        { skill: 'Git', kind: 'required', factIds: [git.id], reason: 'Used GitHub.' },
        { skill: 'Docker', kind: 'preferred', factIds: [], reason: 'No fact mentions Docker.' },
      ],
      recommendedProjects: [
        { project: 'Hotel Booking', skills: 2 },
        { project: 'Chat App', skills: 1 },
      ],
      rejectedCitations: 0,
    });
    const call = await prisma.llmCall.findFirstOrThrow({ where: { purpose: 'job-match' } });
    expect(call).toMatchObject({
      jobId: id,
      outcome: 'ok',
      promptTokens: FAKE_MATCH_USAGE.promptTokens,
      outputTokens: FAKE_MATCH_USAGE.outputTokens,
      durationMs: FAKE_MATCH_USAGE.durationMs,
    });
    // The prompt holds the skills and the facts, never the post itself.
    const [system, user] = llm.matchCalls[0];
    expect(system.role).toBe('system');
    expect(user.content).toContain('S1 (required): Flutter');
    expect(user.content).toContain('S4 (preferred): Docker');
    expect(user.content).toContain(FLUTTER_FACT.statement);
    expect(user.content).not.toContain(POST);
  });

  it('a fake citation is ignored and does not raise the score', async () => {
    await start(
      {
        verdicts: [{ skill: 'S1', facts: ['F99'], reason: 'F99 proves Flutter.' }],
      },
      { ...EXTRACTION, requiredSkills: ['Flutter'], preferredSkills: [] },
    );
    const id = await analysedJob();
    await addFact(GIT_FACT);
    await alice.post(`/api/jobs/${id}/match`).expect(202);

    await worker.runOnce();

    const { match } = await getJob(id);
    expect(match).toMatchObject({ score: 0, rejectedCitations: 1 });
    expect(match!.skills[0]).toEqual({
      skill: 'Flutter',
      kind: 'required',
      factIds: [],
      reason: null,
    });
  });

  it("another user's facts never reach the prompt", async () => {
    await start({ verdicts: [] });
    const bob = await signedIn('bob@example.com');
    await addFact(
      { project: 'Secret', statement: 'Bob wrote a Flutter plugin.', tags: ['Flutter'] },
      bob,
    );
    const id = await analysedJob();
    await addFact(FLUTTER_FACT);
    await alice.post(`/api/jobs/${id}/match`).expect(202);

    await worker.runOnce();

    const prompt = llm.matchCalls[0].map((message) => message.content).join('\n');
    expect(prompt).toContain(FLUTTER_FACT.statement);
    expect(prompt).not.toContain('Bob wrote a Flutter plugin.');
  });

  it('a fact added while the model is matching makes the result stale', async () => {
    await start(async () => {
      await addFact(GIT_FACT); // the user adds a fact while "Matching…" shows
      return { verdicts: [] };
    });
    const id = await analysedJob();
    await addFact(FLUTTER_FACT);
    await alice.post(`/api/jobs/${id}/match`).expect(202);
    await worker.runOnce();

    const job = await getJob(id);
    expect(job.matchStatus).toBe('DONE');
    expect(job.matchStale).toBe(true);
  });

  it('deleting a cited fact makes the match stale', async () => {
    await start((messages) => {
      const line = messages[1].content
        .split('\n')
        .find((text) => text.includes('booking screens'))!;
      return { verdicts: [{ skill: 'S1', facts: [/^\[(F\d+)\]/.exec(line)![1]], reason: 'r' }] };
    });
    const id = await analysedJob();
    const fact = await addFact(FLUTTER_FACT);
    await alice.post(`/api/jobs/${id}/match`).expect(202);
    await worker.runOnce();
    expect(labelOf(FLUTTER_FACT.statement)).toBe('F1');
    expect((await getJob(id)).matchStale).toBe(false);

    await alice.delete(`/api/facts/${fact.id}`).expect(204);

    const job = await getJob(id);
    expect(job.matchStale).toBe(true);
    expect(job.match!.skills[0].factIds).toEqual([fact.id]); // the web shows it as deleted
  });

  it('a model failure leaves FAILED with its message', async () => {
    await start(new LlmTimeoutError('took too long'));
    const id = await analysedJob();
    await addFact(FLUTTER_FACT);
    await alice.post(`/api/jobs/${id}/match`).expect(202);

    await worker.runOnce();

    const job = await getJob(id);
    expect(job).toMatchObject({
      matchStatus: 'FAILED',
      matchError: 'The AI took too long. Try again.',
      match: null,
    });
    const call = await prisma.llmCall.findFirstOrThrow({ where: { purpose: 'job-match' } });
    expect(call).toMatchObject({ jobId: id, outcome: 'timeout' });

    // It can be queued again.
    await alice.post(`/api/jobs/${id}/match`).expect(202);
    expect((await getJob(id)).matchError).toBeNull();
  });

  it('facts deleted after queueing fail the match without calling the model', async () => {
    await start({ verdicts: [] });
    const id = await analysedJob();
    const fact = await addFact(FLUTTER_FACT);
    await alice.post(`/api/jobs/${id}/match`).expect(202);
    await alice.delete(`/api/facts/${fact.id}`).expect(204);

    await worker.runOnce();

    expect(await getJob(id)).toMatchObject({
      matchStatus: 'FAILED',
      matchError: 'Add some facts about your projects first.',
    });
    expect(llm.matchCalls).toHaveLength(0);
  });

  it('an analysis queued before a match runs first', async () => {
    await start({ verdicts: [] });
    const id = await analysedJob();
    await addFact(FLUTTER_FACT);
    const other = `${POST} A second post.`;
    await alice.post('/api/jobs').send({ rawText: other }).expect(201);
    await alice.post(`/api/jobs/${id}/match`).expect(202);

    await worker.runOnce();
    expect(llm.calls.at(-1)).toBe(other);
    expect(llm.matchCalls).toHaveLength(0);

    await worker.runOnce();
    expect(llm.matchCalls).toHaveLength(1);
  });

  it('a chat pauses matches too', async () => {
    await start({ verdicts: [] });
    const id = await analysedJob();
    await addFact(FLUTTER_FACT);
    await alice.post(`/api/jobs/${id}/match`).expect(202);
    const gate = app.get(GpuGate);

    gate.chatStarted();
    await expect(worker.runOnce()).resolves.toBe(false);
    expect((await getJob(id)).matchStatus).toBe('QUEUED');
    gate.chatEnded();

    await expect(worker.runOnce()).resolves.toBe(true);
    expect((await getJob(id)).matchStatus).toBe('DONE');
  });

  it('startup puts a RUNNING match back in the queue', async () => {
    await start({ verdicts: [] });
    const id = await analysedJob();
    await prisma.job.update({ where: { id }, data: { matchStatus: 'RUNNING' } });

    await worker.onApplicationBootstrap();

    expect((await getJob(id)).matchStatus).toBe('QUEUED');
  });
});
