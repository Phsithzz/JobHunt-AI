// Fix the zone before any Date is made, so the local times below mean Bangkok time.
process.env.TZ = 'Asia/Bangkok';

import { formatInterview, fromLocalInput, toLocalInput } from './interview';

describe('the interview field', () => {
  it('reads the browser time as Bangkok time and sends it as UTC', () => {
    expect(fromLocalInput('2026-12-09T10:00')).toBe('2026-12-09T03:00:00.000Z');
  });

  it('shows a stored time in the browser zone', () => {
    expect(toLocalInput('2026-12-09T03:00:00.000Z')).toBe('2026-12-09T10:00');
    expect(toLocalInput('2026-12-09T02:05:00.000Z')).toBe('2026-12-09T09:05');
  });

  it('round-trips what the user typed', () => {
    expect(toLocalInput(fromLocalInput('2026-12-31T23:30'))).toBe('2026-12-31T23:30');
  });

  it('an empty field clears the time, and no time is an empty field', () => {
    expect(fromLocalInput('')).toBeNull();
    expect(fromLocalInput('   ')).toBeNull();
    expect(toLocalInput(null)).toBe('');
  });
});

describe('formatInterview', () => {
  it('shows the day, date and 24-hour time in the browser zone', () => {
    expect(formatInterview('2026-12-09T03:00:00.000Z')).toBe('Wed 9 Dec, 10:00');
    expect(formatInterview('2026-12-09T02:05:00.000Z')).toBe('Wed 9 Dec, 09:05');
    expect(formatInterview('2026-12-31T16:30:00.000Z')).toBe('Thu 31 Dec, 23:30');
  });
});
