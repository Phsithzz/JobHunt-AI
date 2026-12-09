/**
 * The interview time on a job. The api keeps it in UTC; the form and the board show it in the
 * browser's time zone, the way `<input type="datetime-local">` reads and writes it.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** A stored ISO time as the value of a `datetime-local` input (`YYYY-MM-DDTHH:mm`), or `''`. */
export function toLocalInput(iso: string | null): string {
  if (iso === null) return '';
  const at = new Date(iso);
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  return `${date}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

/** What the user typed in a `datetime-local` input, as the ISO time the api stores; `null` clears it. */
export function fromLocalInput(value: string): string | null {
  const trimmed = value.trim();
  // Without an offset, `new Date` reads a date-time as local time, the way the input meant it.
  return trimmed === '' ? null : new Date(trimmed).toISOString();
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `Wed 9 Dec, 10:00` in the browser's zone: the same shape the app and the reminder use. */
export function formatInterview(iso: string): string {
  const at = new Date(iso);
  const day = `${WEEKDAYS[at.getDay()]} ${at.getDate()} ${MONTHS[at.getMonth()]}`;
  return `${day}, ${pad(at.getHours())}:${pad(at.getMinutes())}`;
}
