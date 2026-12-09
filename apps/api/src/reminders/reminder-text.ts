import type { PushMessage } from '../push/push-sender';

export type ReminderKind = 'day' | 'hour';

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;

/**
 * Which reminder is due now, if any. The day one from 24 hours until 1 hour before, the hour one
 * in the last hour; each only once. A window that closed while the api was off is skipped, and
 * nothing is sent once the interview has started.
 */
export function dueReminder(
  job: { interviewAt: Date; remindedDayAt: Date | null; remindedHourAt: Date | null },
  now: Date,
): ReminderKind | null {
  const until = job.interviewAt.getTime() - now.getTime();
  if (until <= 0 || until > DAY) return null;
  if (until <= HOUR) return job.remindedHourAt === null ? 'hour' : null;
  return job.remindedDayAt === null ? 'day' : null;
}

/** `Wed 9 Dec, 10:00` in the given zone: the shape the web and the app use too. */
export function formatInterview(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(at);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')}, ${part('hour')}:${part('minute')}`;
}

/** What the phone shows. The data tells the app which job to open when it is tapped. */
export function reminderMessage(
  job: { id: string; title: string | null; company: string | null; interviewAt: Date },
  kind: ReminderKind,
  timeZone: string,
): PushMessage {
  const title = job.title ?? 'Untitled job';
  return {
    title:
      kind === 'day'
        ? `Interview on ${formatInterview(job.interviewAt, timeZone)}`
        : 'Interview in 1 hour',
    body: job.company ? `${title} at ${job.company}` : title,
    data: { jobId: job.id, kind: `interview-${kind}` },
  };
}
