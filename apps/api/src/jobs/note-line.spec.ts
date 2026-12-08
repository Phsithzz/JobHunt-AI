import { noteLine } from './note-line';

describe('noteLine', () => {
  // 18:30 UTC on 7 December is already 01:30 on 8 December in Bangkok.
  const lateEvening = new Date('2026-12-07T18:30:00Z');

  it('starts with the Bangkok date and the token name', () => {
    expect(noteLine('Call back', 'Claude Code', lateEvening)).toBe(
      '2026-12-08 · Claude Code: Call back',
    );
  });

  it('has the date only without a token', () => {
    expect(noteLine('Call back', null, lateEvening)).toBe('2026-12-08: Call back');
  });
});
