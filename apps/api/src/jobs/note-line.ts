// en-CA writes dates as YYYY-MM-DD; Bangkok is where the user lives, whatever the server's zone.
const BANGKOK_DATE = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Bangkok',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * One appended note: `2026-12-08 · Claude Code: Call back` when a token (named "Claude Code")
 * added it, `2026-12-08: Call back` when the web app did.
 */
export function noteLine(text: string, source: string | null, now: Date): string {
  const date = BANGKOK_DATE.format(now);
  return source ? `${date} · ${source}: ${text}` : `${date}: ${text}`;
}
