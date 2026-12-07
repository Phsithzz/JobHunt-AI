import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { JobExtraction } from '@jobhunt/shared';
import type { Env } from '../../config/env';
import { GpuGate } from '../../llm/gpu-gate';
import { LlmError } from '../../llm/llm-errors';
import { LLM_PROVIDER, type LlmProvider, type LlmUsage } from '../../llm/llm-provider';
import { PrismaService } from '../../prisma/prisma.service';
import { hashPostText } from '../job.mapper';
import { fillableFields } from './apply-extraction';

const PURPOSE = 'job-extraction';
const POLL_MS = 5_000;
const UNEXPECTED = 'The AI returned data in an unexpected shape. Try again.';

type Claimed = { id: string; userId: string; rawText: string };

/**
 * Analyses queued job posts one at a time (the GPU runs one model call at a time anyway). The
 * queue is the job table itself: QUEUED → RUNNING → DONE or FAILED.
 */
@Injectable()
export class ExtractionWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ExtractionWorker.name);
  private readonly enabled: boolean;
  private timer?: NodeJS.Timeout;
  private draining = false;
  private wakeAgain = false;
  private stopped = false;
  private current: string | null = null;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    private readonly config: ConfigService<Env, true>,
    private readonly gate: GpuGate,
  ) {
    this.enabled = config.get('EXTRACTION_WORKER', { infer: true }) === 'on';
    // A chat held the GPU; queued posts can go now.
    gate.onChatsEnded(() => this.notify());
  }

  /** True while a post is with the model (a chat started now would wait for it). */
  get running(): boolean {
    return this.current !== null;
  }

  /** Work cut off by a restart goes back in the queue; then the loop starts (unless turned off). */
  async onApplicationBootstrap(): Promise<void> {
    const { count } = await this.prisma.job.updateMany({
      where: { extractionStatus: 'RUNNING' },
      data: { extractionStatus: 'QUEUED' },
    });
    if (count > 0) this.logger.log(`Re-queued ${count} analysis job(s) left running`);
    if (!this.enabled) return;
    this.timer = setInterval(() => this.notify(), POLL_MS);
    this.notify();
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    clearInterval(this.timer);
  }

  /** Called when a job was queued. Cheap: starts a drain unless one is already running. */
  notify(): void {
    if (!this.enabled || this.stopped) return;
    if (this.draining) {
      this.wakeAgain = true;
      return;
    }
    void this.drain();
  }

  private async drain(): Promise<void> {
    this.draining = true;
    try {
      do {
        this.wakeAgain = false;
        while (!this.stopped && (await this.runOnce())) {
          // keep going while there is work
        }
      } while (this.wakeAgain && !this.stopped);
    } catch (error) {
      this.logger.error(`Extraction loop failed: ${String(error)}`);
    } finally {
      this.draining = false;
    }
  }

  /** Analyses the oldest queued job. Returns false when there was nothing to do. */
  async runOnce(): Promise<boolean> {
    if (this.gate.chatActive) return false; // a chat has the GPU; we are woken when it ends
    const next = await this.prisma.job.findFirst({
      where: { extractionStatus: 'QUEUED' },
      orderBy: { extractionQueuedAt: 'asc' },
      select: { id: true, userId: true, rawText: true },
    });
    if (!next) return false;

    // Conditional update: of several claimers, exactly one sees count === 1.
    const claimed = await this.prisma.job.updateMany({
      where: { id: next.id, extractionStatus: 'QUEUED' },
      data: { extractionStatus: 'RUNNING' },
    });
    if (claimed.count !== 1) return false;

    const started = Date.now();
    this.current = next.id;
    try {
      const { data, usage } = await this.llm.extractJob(next.rawText);
      await this.saveResult(next, data, usage);
    } catch (error) {
      await this.saveFailure(next, error, Date.now() - started);
    } finally {
      this.current = null;
    }
    return true;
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
