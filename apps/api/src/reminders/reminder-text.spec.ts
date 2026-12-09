import { dueReminder, reminderMessage } from './reminder-text';

const interviewAt = new Date('2026-12-09T03:00:00.000Z'); // 10:00 in Bangkok
const before = (ms: number) => new Date(interviewAt.getTime() - ms);
const MIN = 60_000;
const HOUR = 60 * MIN;

const job = (marks: { remindedDayAt?: Date; remindedHourAt?: Date } = {}) => ({
  interviewAt,
  remindedDayAt: marks.remindedDayAt ?? null,
  remindedHourAt: marks.remindedHourAt ?? null,
});

describe('dueReminder', () => {
  it('nothing more than a day ahead', () => {
    expect(dueReminder(job(), before(25 * HOUR))).toBeNull();
    expect(dueReminder(job(), before(24 * HOUR + 1))).toBeNull();
  });

  it('the day reminder from 24 hours until 1 hour before', () => {
    expect(dueReminder(job(), before(24 * HOUR))).toBe('day');
    expect(dueReminder(job(), before(23 * HOUR))).toBe('day');
    expect(dueReminder(job(), before(HOUR + 1))).toBe('day');
  });

  it('the hour reminder in the last hour', () => {
    expect(dueReminder(job(), before(HOUR))).toBe('hour');
    expect(dueReminder(job(), before(59 * MIN))).toBe('hour');
    expect(dueReminder(job(), before(1))).toBe('hour');
  });

  it('nothing once the interview has started', () => {
    expect(dueReminder(job(), interviewAt)).toBeNull();
    expect(dueReminder(job(), before(-MIN))).toBeNull();
  });

  it('a reminder already sent is not due again', () => {
    const sent = before(23 * HOUR);
    expect(dueReminder(job({ remindedDayAt: sent }), before(23 * HOUR))).toBeNull();
    expect(dueReminder(job({ remindedHourAt: sent }), before(30 * MIN))).toBeNull();
  });

  it('the hour reminder is due even when the day one never went out', () => {
    expect(dueReminder(job(), before(30 * MIN))).toBe('hour');
  });
});

describe('reminderMessage', () => {
  const named = { id: 'job-1', title: 'Flutter developer', company: 'Invented Co', interviewAt };

  it('the day reminder names the time in the given zone', () => {
    expect(reminderMessage(named, 'day', 'Asia/Bangkok')).toEqual({
      title: 'Interview on Wed 9 Dec, 10:00',
      body: 'Flutter developer at Invented Co',
      data: { jobId: 'job-1', kind: 'interview-day' },
    });
    expect(reminderMessage(named, 'day', 'Europe/London').title).toBe(
      'Interview on Wed 9 Dec, 03:00',
    );
  });

  it('the hour reminder', () => {
    expect(reminderMessage(named, 'hour', 'Asia/Bangkok')).toEqual({
      title: 'Interview in 1 hour',
      body: 'Flutter developer at Invented Co',
      data: { jobId: 'job-1', kind: 'interview-hour' },
    });
  });

  it('a job without a company or a title', () => {
    expect(reminderMessage({ ...named, company: null }, 'hour', 'Asia/Bangkok').body).toBe(
      'Flutter developer',
    );
    expect(reminderMessage({ ...named, title: null }, 'hour', 'Asia/Bangkok').body).toBe(
      'Untitled job at Invented Co',
    );
  });
});
