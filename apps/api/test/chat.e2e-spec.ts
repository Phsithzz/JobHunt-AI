import type { NestExpressApplication } from '@nestjs/platform-express';
import {
  chatMessageListSchema,
  chatStreamEventSchema,
  type ChatStreamEvent,
  type JobExtraction,
} from '@jobhunt/shared';
import request from 'supertest';
import { ACCESS_COOKIE } from '../src/auth/auth-cookies';
import { ChatService } from '../src/chat/chat.service';
import { AiWorker } from '../src/jobs/ai-worker/ai.worker';
import { GpuGate } from '../src/llm/gpu-gate';
import { LlmTimeoutError, LlmUnavailableError } from '../src/llm/llm-errors';
import type { LlmChatChunk, LlmChatMessage } from '../src/llm/llm-provider';
import type { PrismaService } from '../src/prisma/prisma.service';
import {
  createTestApp,
  FAKE_CHAT_USAGE,
  fakeLlm,
  resetDb,
  type FakeChat,
} from './support/test-app';
import { cookieValue } from './support/cookies';

type Agent = ReturnType<typeof request.agent>;

const POST = 'Junior Flutter developer at Acme. Flutter, Dart and Git. 25,000-37,000 THB a month.';
const EXTRACTION: JobExtraction = {
  title: 'Junior Flutter developer',
  company: 'Acme',
  seniority: 'junior',
  employmentType: 'full-time',
  yearsOfExperienceMin: 0,
  yearsOfExperienceMax: null,
  salary: { min: 25000, max: 37000, currency: 'THB', period: 'month' },
  location: null,
  workMode: 'unknown',
  requiredSkills: ['Flutter', 'Dart', 'Git'],
  preferredSkills: [],
};

/** Resolves when `release()` is called: lets a test hold a fake answer open. */
function gate() {
  let release!: () => void;
  const opened = new Promise<void>((resolve) => (release = resolve));
  return { opened, release };
}

async function waitFor(condition: () => boolean): Promise<void> {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise((r) => setTimeout(r, 10));
  if (!condition()) throw new Error('condition never became true');
}

/** Waits until the signal aborts, then throws its reason like a real aborted fetch. */
const untilAborted = (signal: AbortSignal) =>
  new Promise<never>((_resolve, reject) => {
    if (signal.aborted) reject(signal.reason);
    signal.addEventListener('abort', () => reject(signal.reason));
  });

/** The events in an SSE body; `: ping` comments are skipped. */
function framesOf(body: string): ChatStreamEvent[] {
  return body
    .split('\n\n')
    .filter((frame) => frame.startsWith('event: '))
    .map((frame) => {
      const data = frame.split('\n').find((line) => line.startsWith('data: '));
      return chatStreamEventSchema.parse(JSON.parse(data!.slice('data: '.length)));
    });
}

async function eventually(condition: () => Promise<boolean>): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (await condition()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('condition never became true');
}

describe('chat service (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let chat: ChatService;
  let alice: Agent;
  let aliceId: string;
  let llm: ReturnType<typeof fakeLlm>;

  async function start(
    chatBehaviour: FakeChat,
    extraction: Parameters<typeof fakeLlm>[0] = EXTRACTION,
  ) {
    llm = fakeLlm(extraction, chatBehaviour);
    ({ app, prisma } = await createTestApp({ llm }));
    await resetDb(prisma);
    chat = app.get(ChatService);
    alice = await signUp('alice@example.com');
    aliceId = (await prisma.user.findUniqueOrThrow({ where: { email: 'alice@example.com' } })).id;
  }

  async function signUp(email: string): Promise<Agent> {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/auth/register')
      .send({ email, password: 'correct horse battery' })
      .expect(201);
    return agent;
  }

  const createJob = (agent: Agent = alice, rawText = POST) =>
    agent
      .post('/api/jobs')
      .send({ title: 'Flutter Dev', company: 'Acme', rawText })
      .expect(201)
      .then((res) => (res.body as { id: string }).id);

  /** One whole exchange through the service, collecting what it emits. */
  async function ask(jobId: string, content: string, signal = new AbortController().signal) {
    const started = await chat.start(aliceId, jobId, content);
    const events: ChatStreamEvent[] = [];
    await chat.stream(aliceId, started, signal, (event) => events.push(event));
    return { started, events };
  }

  const assistantMessages = () =>
    prisma.chatMessage.findMany({ where: { role: 'ASSISTANT' }, include: { llmCall: true } });

  afterEach(async () => {
    await app?.close();
  });

  it('a full answer: started data saved, deltas, done; LlmCall linked with purpose chat', async () => {
    await start(['Flutter ', 'and Dart.']);
    const jobId = await createJob();

    const { started, events } = await ask(jobId, 'What does it need?');

    expect(started.userMessage).toMatchObject({ role: 'USER', content: 'What does it need?' });
    expect(events.map((e) => e.type)).toEqual(['delta', 'delta', 'done']);
    const done = events[2] as Extract<ChatStreamEvent, { type: 'done' }>;
    expect(done.message).toMatchObject({
      id: started.assistantMessageId,
      role: 'ASSISTANT',
      content: 'Flutter and Dart.',
      status: 'DONE',
      usage: { promptTokens: 1512, outputTokens: 297, durationMs: 34956 },
    });
    const [saved] = await assistantMessages();
    expect(saved.llmCall).toMatchObject({
      purpose: 'chat',
      outcome: 'ok',
      jobId,
      model: FAKE_CHAT_USAGE.model,
    });
    expect(await prisma.chatMessage.count()).toBe(2);
  });

  it('the prompt sent to the model holds the job post and the earlier turns', async () => {
    await start(['Flutter and Dart.']);
    const jobId = await createJob();
    await ask(jobId, 'What does it need?');
    await ask(jobId, 'And the salary?');

    const second = llm.chatCalls[1];
    expect(second[1].content).toContain(POST);
    expect(second.slice(3).map((m) => [m.role, m.content])).toEqual([
      ['user', 'What does it need?'],
      ['assistant', 'Flutter and Dart.'],
      ['user', 'And the salary?'],
    ]);
  });

  it('emits waiting when the worker is analysing a job', async () => {
    const analysis = gate();
    await start(['Hi'], () => analysis.opened.then(() => EXTRACTION));
    const jobId = await createJob();
    const worker = app.get(AiWorker);
    const running = worker.runOnce();
    await waitFor(() => worker.running);

    const { events } = await ask(jobId, 'Hello?');
    analysis.release();
    await running;

    expect(events[0]).toEqual({ type: 'waiting' });
  });

  it('a model error before any text: FAILED with the user message and an error event', async () => {
    await start(new LlmUnavailableError('connection refused'));
    const jobId = await createJob();

    const { events } = await ask(jobId, 'Hello?');

    const message = 'The AI service is not reachable. Is Ollama running?';
    expect(events).toEqual([{ type: 'error', message }]);
    const [saved] = await assistantMessages();
    expect(saved).toMatchObject({ status: 'FAILED', content: '', error: message });
    expect(saved.llmCall).toMatchObject({ outcome: 'unavailable', promptTokens: null });
  });

  it('an error after some text: STOPPED with the partial text', async () => {
    await start(async function* (): AsyncGenerator<LlmChatChunk> {
      yield { type: 'delta', text: 'Half an ' };
      throw new LlmTimeoutError('too slow');
    });
    const jobId = await createJob();

    const { events } = await ask(jobId, 'Hello?');

    expect(events.map((e) => e.type)).toEqual(['delta', 'error']);
    const [saved] = await assistantMessages();
    expect(saved).toMatchObject({
      status: 'STOPPED',
      content: 'Half an ',
      error: 'The AI took too long. Try again.',
    });
    expect(saved.llmCall?.outcome).toBe('timeout');
  });

  it('stopping keeps the partial text as STOPPED with outcome stopped', async () => {
    await start(async function* (
      _messages: LlmChatMessage[],
      signal: AbortSignal,
    ): AsyncGenerator<LlmChatChunk> {
      yield { type: 'delta', text: 'Part ' };
      await untilAborted(signal);
    });
    const jobId = await createJob();
    const stop = new AbortController();

    const started = await chat.start(aliceId, jobId, 'Hello?');
    const events: ChatStreamEvent[] = [];
    await chat.stream(aliceId, started, stop.signal, (event) => {
      events.push(event);
      if (event.type === 'delta') stop.abort();
    });

    expect(events.map((e) => e.type)).toEqual(['delta']);
    const [saved] = await assistantMessages();
    expect(saved).toMatchObject({ status: 'STOPPED', content: 'Part ', error: null });
    expect(saved.llmCall).toMatchObject({
      outcome: 'stopped',
      promptTokens: null,
      outputTokens: null,
    });
  });

  it('a second message while one is streaming is refused', async () => {
    const answer = gate();
    await start(async function* (): AsyncGenerator<LlmChatChunk> {
      await answer.opened;
      yield { type: 'done', usage: FAKE_CHAT_USAGE };
    });
    const jobId = await createJob();

    const first = await chat.start(aliceId, jobId, 'First');
    const streaming = chat.stream(aliceId, first, new AbortController().signal, () => {});
    await expect(chat.start(aliceId, jobId, 'Second')).rejects.toMatchObject({
      status: 409,
      message: 'An answer is still being written',
    });
    answer.release();
    await streaming;

    await expect(chat.start(aliceId, jobId, 'Third')).resolves.toBeDefined();
  });

  it("another user's job is 404", async () => {
    await start(['Hi']);
    const bob = await signUp('bob@example.com');
    const bobsJob = await createJob(bob);

    await expect(chat.start(aliceId, bobsJob, 'Hello?')).rejects.toMatchObject({ status: 404 });
    await expect(chat.list(aliceId, bobsJob)).rejects.toMatchObject({ status: 404 });
    await expect(chat.clear(aliceId, bobsJob)).rejects.toMatchObject({ status: 404 });
  });

  it('a post too long for the context is refused before anything is saved', async () => {
    await start(['Hi']);
    const longJob = await createJob(alice, 'x'.repeat(20_000));

    await expect(chat.start(aliceId, longJob, 'Hello?')).rejects.toMatchObject({ status: 400 });
    expect(await prisma.chatMessage.count()).toBe(0);
    // the refusal released the one-answer-at-a-time mark
    await expect(ask(await createJob(), 'Hello?')).resolves.toBeDefined();
  });

  it('startup turns STREAMING answers into STOPPED', async () => {
    await start(['Hi']);
    const jobId = await createJob();
    const left = await prisma.chatMessage.create({
      data: { jobId, userId: aliceId, role: 'ASSISTANT', content: 'cut', status: 'STREAMING' },
    });

    await chat.onApplicationBootstrap();

    expect((await prisma.chatMessage.findUniqueOrThrow({ where: { id: left.id } })).status).toBe(
      'STOPPED',
    );
  });

  it('the job deleted during the answer: nothing throws, LlmCall kept with jobId null', async () => {
    const answer = gate();
    await start(async function* (): AsyncGenerator<LlmChatChunk> {
      yield { type: 'delta', text: 'Flutter' };
      await answer.opened;
      yield { type: 'done', usage: FAKE_CHAT_USAGE };
    });
    const jobId = await createJob();

    const started = await chat.start(aliceId, jobId, 'Hello?');
    const streaming = chat.stream(aliceId, started, new AbortController().signal, () => {});
    await alice.delete(`/api/jobs/${jobId}`).expect(204);
    answer.release();

    await expect(streaming).resolves.toBeUndefined();
    expect(await prisma.chatMessage.count()).toBe(0);
    const calls = await prisma.llmCall.findMany({ where: { purpose: 'chat' } });
    expect(calls).toEqual([expect.objectContaining({ jobId: null, outcome: 'ok' })]);
  });

  it('the gate is released after every outcome', async () => {
    let mode: 'ok' | 'fail' | 'stop' = 'ok';
    await start(async function* (
      _messages: LlmChatMessage[],
      signal: AbortSignal,
    ): AsyncGenerator<LlmChatChunk> {
      if (mode === 'fail') throw new LlmUnavailableError('down');
      yield { type: 'delta', text: 'x' };
      if (mode === 'stop') await untilAborted(signal);
      yield { type: 'done', usage: FAKE_CHAT_USAGE };
    });
    const gpu = app.get(GpuGate);
    const jobId = await createJob();

    await ask(jobId, 'ok');
    expect(gpu.chatActive).toBe(false);
    mode = 'fail';
    await ask(jobId, 'fail');
    expect(gpu.chatActive).toBe(false);
    mode = 'stop';
    const stop = new AbortController();
    const started = await chat.start(aliceId, jobId, 'stop');
    await chat.stream(aliceId, started, stop.signal, () => stop.abort());
    expect(gpu.chatActive).toBe(false);
  });

  describe('facts and citations', () => {
    // Invented facts: tests never hold the owner's real projects.
    const FLUTTER_FACT = {
      project: 'Hotel Booking',
      statement: 'Built the booking screens in Flutter.',
      tags: ['Flutter'],
    };
    const addFact = (agent: Agent, fact: Record<string, unknown>) =>
      agent
        .post('/api/facts')
        .send(fact)
        .expect(201)
        .then((res) => (res.body as { id: string }).id);

    it("the prompt holds the user's facts, not another user's", async () => {
      await start(['Noted.']);
      const bob = await signUp('bob@example.com');
      await addFact(bob, { project: 'Secret', statement: 'Bob shipped a Flutter plugin.' });
      await addFact(alice, FLUTTER_FACT);
      const jobId = await createJob();

      await ask(jobId, 'What have I done with Flutter?');

      const jobMessage = llm.chatCalls[0][1].content;
      expect(jobMessage).toContain(
        'Facts about the user:\n[F1] (Hotel Booking) Built the booking screens in Flutter. Tags: Flutter',
      );
      expect(jobMessage).not.toContain('Bob shipped');
    });

    it('labels split across deltas are resolved in the saved answer', async () => {
      await start(['Built it [F', '1] and [F9]']);
      const factId = await addFact(alice, FLUTTER_FACT);
      const jobId = await createJob();

      const { events } = await ask(jobId, 'Write a bullet');

      const saved = `Built it [fact:${factId}] and [fact:unknown]`;
      const done = events.at(-1) as Extract<ChatStreamEvent, { type: 'done' }>;
      expect(done.message.content).toBe(saved);
      expect((await assistantMessages())[0].content).toBe(saved);
    });

    it('history citations go back to the model as labels', async () => {
      await start(['You built it [F1] and led it [F4].']);
      await addFact(alice, FLUTTER_FACT);
      const jobId = await createJob();
      await ask(jobId, 'Write a bullet');

      await ask(jobId, 'Shorter?');

      const history = llm.chatCalls[1].slice(3).map((message) => message.content);
      expect(history[1]).toBe('You built it [F1] and led it [no evidence].');
    });
  });

  describe('routes', () => {
    const post = (jobId: string, content: string, agent: Agent = alice) =>
      agent.post(`/api/jobs/${jobId}/chat`).send({ content });

    it('POST chat streams started, delta and done as text/event-stream', async () => {
      await start(['Flutter ', 'and Dart.']);
      const jobId = await createJob();

      const res = await post(jobId, 'What does it need?').expect(200);

      expect(res.headers['content-type']).toMatch(/^text\/event-stream/);
      expect(res.headers['cache-control']).toBe('no-cache, no-transform');
      expect(res.headers['x-accel-buffering']).toBe('no');
      const events = framesOf(res.text);
      expect(events.map((e) => e.type)).toEqual(['started', 'delta', 'delta', 'done']);
      expect(events[0]).toMatchObject({
        userMessage: { role: 'USER', content: 'What does it need?' },
      });
      expect(events[3]).toMatchObject({
        message: { role: 'ASSISTANT', content: 'Flutter and Dart.', status: 'DONE' },
      });
    });

    it('GET messages lists the conversation oldest first with usage', async () => {
      await start(['Flutter and Dart.']);
      const jobId = await createJob();
      await post(jobId, 'What does it need?').expect(200);

      const res = await alice.get(`/api/jobs/${jobId}/messages`).expect(200);

      expect(chatMessageListSchema.parse(res.body)).toMatchObject([
        { role: 'USER', content: 'What does it need?', status: 'DONE', usage: null },
        {
          role: 'ASSISTANT',
          content: 'Flutter and Dart.',
          status: 'DONE',
          usage: { promptTokens: 1512, outputTokens: 297, durationMs: 34956 },
        },
      ]);
    });

    it('DELETE messages clears it', async () => {
      await start(['Hi']);
      const jobId = await createJob();
      await post(jobId, 'Hello?').expect(200);

      await alice.delete(`/api/jobs/${jobId}/messages`).expect(204);

      expect((await alice.get(`/api/jobs/${jobId}/messages`).expect(200)).body).toEqual([]);
    });

    it("400 for empty content and 404 for another user's job, as JSON", async () => {
      await start(['Hi']);
      const jobId = await createJob();
      const bob = await signUp('bob@example.com');
      const bobsJob = await createJob(bob);

      const empty = await post(jobId, '   ').expect(400);
      expect(empty.headers['content-type']).toMatch(/json/);
      const other = await post(bobsJob, 'Hello?').expect(404);
      expect(other.body).toMatchObject({ message: 'Job not found' });
      await alice.get(`/api/jobs/${bobsJob}/messages`).expect(404);
      await alice.delete(`/api/jobs/${bobsJob}/messages`).expect(404);
      expect(await prisma.chatMessage.count()).toBe(0);
    });

    it('409 while an answer is streaming', async () => {
      const answer = gate();
      await start(async function* (): AsyncGenerator<LlmChatChunk> {
        await answer.opened;
        yield { type: 'done', usage: FAKE_CHAT_USAGE };
      });
      const jobId = await createJob();
      const first = await chat.start(aliceId, jobId, 'First');
      const streaming = chat.stream(aliceId, first, new AbortController().signal, () => {});

      const res = await post(jobId, 'Second').expect(409);

      expect(res.body).toMatchObject({ message: 'An answer is still being written' });
      answer.release();
      await streaming;
    });

    it('429 on the 11th message in a minute', async () => {
      await start(['Hi']);
      const jobId = await createJob();
      for (let i = 0; i < 10; i++) await post(jobId, `Question ${i}`).expect(200);

      await post(jobId, 'One too many').expect(429);
    });

    it('a client that disconnects mid-stream leaves the answer STOPPED', async () => {
      await start(async function* (
        _messages: LlmChatMessage[],
        signal: AbortSignal,
      ): AsyncGenerator<LlmChatChunk> {
        yield { type: 'delta', text: 'Part ' };
        await untilAborted(signal);
      });
      const jobId = await createJob();
      const login = await request(app.getHttpServer())
        .post('/api/auth/login')
        .send({ email: 'alice@example.com', password: 'correct horse battery' });
      await app.listen(0, '127.0.0.1');

      // A real connection the test can cut, like a browser's Stop or a closed tab.
      const stop = new AbortController();
      const res = await fetch(`${await app.getUrl()}/api/jobs/${jobId}/chat`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          cookie: `${ACCESS_COOKIE}=${cookieValue(login, ACCESS_COOKIE)}`,
        },
        body: JSON.stringify({ content: 'Hello?' }),
        signal: stop.signal,
      });
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let text = '';
      while (!text.includes('event: delta')) {
        const { value, done } = await reader.read();
        if (done) break;
        text += decoder.decode(value, { stream: true });
      }
      expect(text).toContain('event: delta');
      stop.abort();

      await eventually(async () => (await assistantMessages())[0]?.status === 'STOPPED');
      const [saved] = await assistantMessages();
      expect(saved).toMatchObject({ content: 'Part ', error: null });
      expect(saved.llmCall?.outcome).toBe('stopped');
    });
  });
});
