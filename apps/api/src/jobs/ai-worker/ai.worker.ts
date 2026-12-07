import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { GpuGate } from '../../llm/gpu-gate';
import { AI_TASKS, type AiTask } from './ai-task';

const POLL_MS = 5_000;

/**
 * Runs queued AI work one item at a time (the GPU runs one model call at a time anyway). The
 * queue is the job table itself: each task keeps its own QUEUED → RUNNING → DONE or FAILED
 * status, and the oldest queued item of any task goes first.
 */
@Injectable()
export class AiWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(AiWorker.name);
  private readonly enabled: boolean;
  private timer?: NodeJS.Timeout;
  private draining = false;
  private wakeAgain = false;
  private stopped = false;
  private current: string | null = null;

  constructor(
    @Inject(AI_TASKS) private readonly tasks: AiTask[],
    config: ConfigService<Env, true>,
    private readonly gate: GpuGate,
  ) {
    this.enabled = config.get('EXTRACTION_WORKER', { infer: true }) === 'on';
    // A chat held the GPU; queued work can go now.
    gate.onChatsEnded(() => this.notify());
  }

  /** True while an item is with the model (a chat started now would wait for it). */
  get running(): boolean {
    return this.current !== null;
  }

  /** Work cut off by a restart goes back in the queue; then the loop starts (unless turned off). */
  async onApplicationBootstrap(): Promise<void> {
    for (const task of this.tasks) {
      const count = await task.recover();
      if (count > 0) this.logger.log(`Re-queued ${count} ${task.name} item(s) left running`);
    }
    if (!this.enabled) return;
    this.timer = setInterval(() => this.notify(), POLL_MS);
    this.notify();
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    clearInterval(this.timer);
  }

  /** Called when work was queued. Cheap: starts a drain unless one is already running. */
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
      this.logger.error(`AI worker loop failed: ${String(error)}`);
    } finally {
      this.draining = false;
    }
  }

  /** Runs the oldest queued item of any task. Returns false when there was nothing to do. */
  async runOnce(): Promise<boolean> {
    if (this.gate.chatActive) return false; // a chat has the GPU; we are woken when it ends

    let pick: { task: AiTask; id: string; queuedAt: Date } | null = null;
    for (const task of this.tasks) {
      const next = await task.next();
      if (next && (pick === null || next.queuedAt < pick.queuedAt)) pick = { task, ...next };
    }
    if (!pick) return false;
    if (!(await pick.task.claim(pick.id))) return false;

    this.current = pick.id;
    try {
      await pick.task.run(pick.id);
    } finally {
      this.current = null;
    }
    return true;
  }
}
