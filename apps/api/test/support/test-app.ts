import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { JobExtraction, MatchOutput } from '@jobhunt/shared';
import { configureApp, type ConfigureAppOptions } from '../../src/app.setup';
import { AppModule } from '../../src/app.module';
import { LlmUnavailableError } from '../../src/llm/llm-errors';
import {
  LLM_PROVIDER,
  type LlmChatChunk,
  type LlmChatMessage,
  type LlmProvider,
  type LlmUsage,
} from '../../src/llm/llm-provider';
import { PrismaService } from '../../src/prisma/prisma.service';

type FakeBehaviour =
  | JobExtraction
  | Error
  | ((text: string) => JobExtraction | Error | Promise<JobExtraction | Error>);

/** Pieces of the answer, an error, or a function for answers that wait, fail midway, etc. */
export type FakeChat =
  | string[]
  | Error
  | ((messages: LlmChatMessage[], signal: AbortSignal) => AsyncIterable<LlmChatChunk>);

export const FAKE_CHAT_USAGE: LlmUsage = {
  model: 'fake-model',
  promptTokens: 1512,
  outputTokens: 297,
  durationMs: 34956,
};

/** Verdicts, an error, or a function of the prompt for answers that depend on it. */
export type FakeMatch =
  | MatchOutput
  | Error
  | ((messages: LlmChatMessage[]) => MatchOutput | Error | Promise<MatchOutput | Error>);

export const FAKE_MATCH_USAGE: LlmUsage = {
  model: 'fake-model',
  promptTokens: 1104,
  outputTokens: 388,
  durationMs: 4321,
};

/** A stand-in model: answers with fixed data or an error, and remembers what it was asked. */
export function fakeLlm(
  behaviour: FakeBehaviour,
  chat: FakeChat = new LlmUnavailableError('No language model in tests'),
  match: FakeMatch = new LlmUnavailableError('No language model in tests'),
): LlmProvider & {
  calls: string[];
  chatCalls: LlmChatMessage[][];
  matchCalls: LlmChatMessage[][];
} {
  const calls: string[] = [];
  const chatCalls: LlmChatMessage[][] = [];
  const matchCalls: LlmChatMessage[][] = [];
  return {
    calls,
    chatCalls,
    matchCalls,
    async matchJob(messages: LlmChatMessage[]) {
      matchCalls.push(messages);
      const outcome = typeof match === 'function' ? await match(messages) : match;
      if (outcome instanceof Error) throw outcome;
      return { data: outcome, usage: FAKE_MATCH_USAGE };
    },
    async extractJob(text: string) {
      calls.push(text);
      const outcome = typeof behaviour === 'function' ? await behaviour(text) : behaviour;
      if (outcome instanceof Error) throw outcome;
      return {
        data: outcome,
        usage: { model: 'fake-model', promptTokens: 812, outputTokens: 205, durationMs: 1234 },
      };
    },
    async *chat(messages: LlmChatMessage[], signal: AbortSignal) {
      chatCalls.push(messages);
      if (chat instanceof Error) throw chat;
      if (typeof chat === 'function') {
        yield* chat(messages, signal);
        return;
      }
      for (const text of chat) yield { type: 'delta' as const, text };
      yield { type: 'done' as const, usage: FAKE_CHAT_USAGE };
    },
  };
}

/** The real app (real Prisma, test database), configured exactly like main.ts. */
export async function createTestApp(
  options: ConfigureAppOptions & { llm?: LlmProvider } = {},
): Promise<{ app: NestExpressApplication; prisma: PrismaService }> {
  const { llm, ...appOptions } = options;
  // Tests never reach a real model: without an explicit fake, every call fails.
  const provider = llm ?? fakeLlm(new LlmUnavailableError('No language model in tests'));
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(LLM_PROVIDER)
    .useValue(provider)
    .compile();
  const app = configureApp(moduleRef.createNestApplication<NestExpressApplication>(), appOptions);
  await app.init();
  return { app, prisma: app.get(PrismaService) };
}

export async function resetDb(prisma: PrismaService): Promise<void> {
  await prisma.$executeRaw`TRUNCATE "AccessToken", "DeviceToken", "ChatMessage", "LlmCall", "EvidenceFact", "Job", "RefreshToken", "User" RESTART IDENTITY CASCADE`;
}
