import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { JobMatch } from '@jobhunt/shared';
import type { Env } from '../config/env';
import { FactsService } from '../facts/facts.service';
import { selectFacts } from '../facts/select-facts';
import type { AiTask } from '../jobs/ai-worker/ai-task';
import { LlmError } from '../llm/llm-errors';
import { LLM_PROVIDER, type LlmProvider, type LlmUsage } from '../llm/llm-provider';
import { PrismaService } from '../prisma/prisma.service';
import { checkMatch } from './check-match';
import { buildMatchPrompt, matchFactBudget } from './match-prompt';
import { skillsToMatch } from './match-refusal';

const PURPOSE = 'job-match';
const UNEXPECTED = 'The AI returned data in an unexpected shape. Try again.';

type Claimed = { id: string; userId: string };

/**
 * Matches a queued job against its owner's facts (see AiWorker). The model only judges each
 * skill by label; `checkMatch` drops citations it was not offered and computes the score.
 */
@Injectable()
export class MatchTask implements AiTask {
  readonly name = 'match';
  private readonly logger = new Logger(MatchTask.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    private readonly config: ConfigService<Env, true>,
    private readonly facts: FactsService,
  ) {}

  async next(): Promise<{ id: string; queuedAt: Date } | null> {
    const job = await this.prisma.job.findFirst({
      where: { matchStatus: 'QUEUED' },
      orderBy: { matchQueuedAt: 'asc' },
      select: { id: true, matchQueuedAt: true },
    });
    return job && { id: job.id, queuedAt: job.matchQueuedAt ?? new Date(0) };
  }

  async claim(id: string): Promise<boolean> {
    const { count } = await this.prisma.job.updateMany({
      where: { id, matchStatus: 'QUEUED' },
      data: { matchStatus: 'RUNNING' },
    });
    return count === 1;
  }

  async run(id: string): Promise<void> {
    // The match is as old as its inputs: a fact or analysis changed during the model call must
    // still make it stale, so matchedAt is the time they were read, not the time it is saved.
    const readAt = new Date();
    const job = await this.prisma.job.findUnique({
      where: { id },
      select: { id: true, userId: true, extractionStatus: true, extraction: true },
    });
    if (!job) return; // deleted right after it was claimed
    const started = Date.now();
    try {
      const facts = await this.facts.forPrompt(job.userId);
      const ready = skillsToMatch(job, facts.length);
      if ('refusal' in ready) {
        // The analysis or the facts changed after the match was asked for.
        await this.prisma.job.updateMany({
          where: { id, matchStatus: 'RUNNING' },
          data: { matchStatus: 'FAILED', matchError: ready.refusal },
        });
        return;
      }
      const numCtx = this.config.get('OLLAMA_NUM_CTX', { infer: true });
      const chosen = selectFacts(
        facts,
        ready.skills.map((skill) => skill.skill),
        matchFactBudget(numCtx, ready.skills),
      );
      const { data, usage } = await this.llm.matchJob(buildMatchPrompt(ready.skills, chosen));
      const match = checkMatch({ skills: ready.skills, facts: chosen, output: data });
      await this.saveResult(job, match, usage, readAt);
    } catch (error) {
      await this.saveFailure(job, error, Date.now() - started);
    }
  }

  async recover(): Promise<number> {
    const { count } = await this.prisma.job.updateMany({
      where: { matchStatus: 'RUNNING' },
      data: { matchStatus: 'QUEUED' },
    });
    return count;
  }

  private async saveResult(
    job: Claimed,
    match: JobMatch,
    usage: LlmUsage,
    readAt: Date,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const done = await tx.job.updateMany({
        where: { id: job.id, matchStatus: 'RUNNING' },
        data: { matchStatus: 'DONE', match, matchError: null, matchedAt: readAt },
      });
      await tx.llmCall.create({
        data: {
          userId: job.userId,
          jobId: done.count === 1 ? job.id : null, // the job may have been deleted meanwhile
          purpose: PURPOSE,
          model: usage.model,
          promptTokens: usage.promptTokens,
          outputTokens: usage.outputTokens,
          durationMs: usage.durationMs,
          outcome: 'ok',
        },
      });
    });
  }

  private async saveFailure(job: Claimed, error: unknown, durationMs: number): Promise<void> {
    const llmError = error instanceof LlmError ? error : null;
    if (!llmError) this.logger.error(`Match of job ${job.id} failed: ${String(error)}`);
    try {
      const { count } = await this.prisma.job.updateMany({
        where: { id: job.id, matchStatus: 'RUNNING' },
        data: { matchStatus: 'FAILED', matchError: llmError?.userMessage ?? UNEXPECTED },
      });
      const detail = error instanceof Error ? error.message : String(error);
      await this.prisma.llmCall.create({
        data: {
          userId: job.userId,
          jobId: count === 1 ? job.id : null,
          purpose: PURPOSE,
          model: this.config.get('OLLAMA_MODEL', { infer: true }),
          durationMs,
          outcome: llmError?.outcome ?? 'error',
          error: detail.slice(0, 2_000),
        },
      });
    } catch (saveError) {
      // Never let bookkeeping crash the loop; the job stays RUNNING and is re-queued on restart.
      this.logger.error(`Could not record the failed match of job ${job.id}: ${String(saveError)}`);
    }
  }
}
