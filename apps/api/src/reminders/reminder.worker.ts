import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';
import { DevicesService } from '../devices/devices.service';
import { PrismaService } from '../prisma/prisma.service';
import { PUSH_SENDER, type PushSender } from '../push/push-sender';
import { dueReminder, reminderMessage } from './reminder-text';

export const REMINDER_POLL_MS = 60_000;
const DAY = 24 * 60 * 60_000;

/**
 * Reminds the user's phones of an interview a day and an hour before (see `dueReminder`). Runs
 * every minute while push is set up. A reminder is marked sent only after the sender returned,
 * so one that failed (Firebase unreachable) is tried again next minute.
 */
@Injectable()
export class ReminderWorker implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(ReminderWorker.name);
  private readonly enabled: boolean;
  private readonly timeZone: string;
  private timer?: NodeJS.Timeout;
  private running = false;
  private stopped = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly devices: DevicesService,
    @Inject(PUSH_SENDER) private readonly push: PushSender,
    config: ConfigService<Env, true>,
  ) {
    this.enabled = config.get('REMINDER_WORKER', { infer: true }) === 'on';
    this.timeZone = config.get('REMINDER_TIME_ZONE', { infer: true });
  }

  onApplicationBootstrap(): void {
    if (!this.push.enabled) {
      this.logger.log('Push is off: FIREBASE_SERVICE_ACCOUNT_FILE is not set');
      return;
    }
    if (!this.enabled) return;
    this.timer = setInterval(() => void this.tick(), REMINDER_POLL_MS);
    void this.tick();
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    clearInterval(this.timer);
  }

  private async tick(): Promise<void> {
    if (this.running || this.stopped) return;
    this.running = true;
    try {
      await this.runOnce();
    } catch (error) {
      this.logger.error(`Reminder loop failed: ${String(error)}`);
    } finally {
      this.running = false;
    }
  }

  /** Sends every reminder due at `now`. Returns how many were handled (sent, or no phone). */
  async runOnce(now = new Date()): Promise<number> {
    const jobs = await this.prisma.job.findMany({
      where: { interviewAt: { gt: now, lte: new Date(now.getTime() + DAY) } },
      select: {
        id: true,
        userId: true,
        title: true,
        company: true,
        interviewAt: true,
        remindedDayAt: true,
        remindedHourAt: true,
      },
    });

    let handled = 0;
    for (const job of jobs) {
      const interviewAt = job.interviewAt;
      if (interviewAt === null) continue; // the query excludes it; this narrows the type
      const kind = dueReminder({ ...job, interviewAt }, now);
      if (kind === null) continue;

      const tokens = await this.devices.tokensFor(job.userId);
      if (tokens.length > 0) {
        try {
          const message = reminderMessage({ ...job, interviewAt }, kind, this.timeZone);
          const { deadTokens } = await this.push.send(tokens, message);
          await this.devices.removeTokens(deadTokens);
        } catch (error) {
          this.logger.warn(`Reminder for job ${job.id} not sent; trying again: ${String(error)}`);
          continue;
        }
      }

      // Only if the time is still the one reminded of: a time moved meanwhile keeps its reminders.
      const sent = kind === 'day' ? { remindedDayAt: now } : { remindedHourAt: now };
      const unsent = kind === 'day' ? { remindedDayAt: null } : { remindedHourAt: null };
      const marked = await this.prisma.job.updateMany({
        where: { id: job.id, interviewAt, ...unsent },
        data: sent,
      });
      handled += marked.count;
    }
    return handled;
  }
}
