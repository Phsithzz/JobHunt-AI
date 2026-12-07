import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { JobExtraction } from '@jobhunt/shared';
import type { Env } from '../../config/env';
import { LlmError } from '../../llm/llm-errors';
import { LLM_PROVIDER, type LlmProvider, type LlmUsage } from '../../llm/llm-provider';
import { PrismaService } from '../../prisma/prisma.service';
import type { AiTask } from '../ai-worker/ai-task';
import { hashPostText } from '../job.mapper';
import { fillableFields } from './apply-extraction';

const PURPOSE = 'job-extraction';
const UNEXPECTED = 'The AI returned data in an unexpected shape. Try again.';

type Claimed = { id: string; userId: string; rawText: string };

/** Reads a queued job post with the model and fills the job from it (see AiWorker). */
@Injectable()
export class ExtractionTask implements AiTask {
  readonly name = 'analysis';
  private readonly logger = new Logger(ExtractionTask.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async next(): Promise<{ id: string; queuedAt: Date } | null> {
    const job = await this.prisma.job.findFirst({
      where: { extractionStatus: 'QUEUED' },
      orderBy: { extractionQueuedAt: 'asc' },
      select: { id: true, extractionQueuedAt: true },
    });
    return job && { id: job.id, queuedAt: job.extractionQueuedAt ?? new Date(0) };
  }

  async claim(id: string): Promise<boolean> {
    const { count } = await this.prisma.job.updateMany({
      where: { id, extractionStatus: 'QUEUED' },
      data: { extractionStatus: 'RUNNING' },
    });
    return count === 1;
  }

  async run(id: string): Promise<void> {
    const job = await this.prisma.job.findUnique({
      where: { id },
      select: { id: true, userId: true, rawText: true },
    });
    if (!job) return; // deleted right after it was claimed
    const started = Date.now();
    try {
      const { data, usage } = await this.llm.extractJob(job.rawText);
      await this.saveResult(job, data, usage);
    } catch (error) {
      await this.saveFailure(job, error, Date.now() - started);
    }
  }

  async recover(): Promise<number> {
    const { count } = await this.prisma.job.updateMany({
      where: { extractionStatus: 'RUNNING' },
      data: { extractionStatus: 'QUEUED' },
    });
    return count;
  }

  private async saveResult(job: Claimed, data: JobExtraction, usage: LlmUsage): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.job.findUnique({
        where: { id: job.id },
        select: { title: true, company: true, salaryMin: true, salaryMax: true },
      });
      const done = current
        ? await tx.job.updateMany({
            where: { id: job.id, extractionStatus: 'RUNNING' },
            data: {
              extractionStatus: 'DONE',
              extraction: data,
              extractionError: null,
              extractedAt: new Date(),
              extractedTextHash: hashPostText(job.rawText),
            },
          })
        : { count: 0 };

      if (current && done.count === 1) {
        // Each fill only applies while the field is still empty, so a value the user typed
        // during the analysis is never overwritten.
        const fill = fillableFields(current, data);
        if (fill.title) {
          await tx.job.updateMany({
            where: { id: job.id, title: null },
            data: { title: fill.title },
          });
        }
        if (fill.company) {
          await tx.job.updateMany({
            where: { id: job.id, company: null },
            data: { company: fill.company },
          });
        }
        if (fill.salaryMin !== undefined && fill.salaryMax !== undefined) {
          await tx.job.updateMany({
            where: { id: job.id, salaryMin: null, salaryMax: null },
            data: { salaryMin: fill.salaryMin, salaryMax: fill.salaryMax },
          });
        }
      }

      await tx.llmCall.create({
        data: {
          userId: job.userId,
          jobId: current ? job.id : null, // the job may have been deleted meanwhile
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
    if (!llmError) this.logger.error(`Analysis of job ${job.id} failed: ${String(error)}`);
    try {
      const { count } = await this.prisma.job.updateMany({
        where: { id: job.id, extractionStatus: 'RUNNING' },
        data: { extractionStatus: 'FAILED', extractionError: llmError?.userMessage ?? UNEXPECTED },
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
      this.logger.error(`Could not record the failure of job ${job.id}: ${String(saveError)}`);
    }
  }
}
