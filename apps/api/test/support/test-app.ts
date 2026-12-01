import { Test } from '@nestjs/testing';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { JobExtraction } from '@jobhunt/shared';
import { configureApp, type ConfigureAppOptions } from '../../src/app.setup';
import { AppModule } from '../../src/app.module';
import { LlmUnavailableError } from '../../src/llm/llm-errors';
import { LLM_PROVIDER, type LlmProvider } from '../../src/llm/llm-provider';
import { PrismaService } from '../../src/prisma/prisma.service';

type FakeBehaviour =
  | JobExtraction
  | Error
  | ((text: string) => JobExtraction | Error | Promise<JobExtraction | Error>);

/** A stand-in model: answers with fixed data or an error, and remembers what it was asked. */
export function fakeLlm(behaviour: FakeBehaviour): LlmProvider & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async extractJob(text: string) {
      calls.push(text);
      const outcome = typeof behaviour === 'function' ? await behaviour(text) : behaviour;
      if (outcome instanceof Error) throw outcome;
      return {
        data: outcome,
        usage: { model: 'fake-model', promptTokens: 812, outputTokens: 205, durationMs: 1234 },
      };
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
  await prisma.$executeRaw`TRUNCATE "ChatMessage", "LlmCall", "Job", "RefreshToken", "User" RESTART IDENTITY CASCADE`;
}
