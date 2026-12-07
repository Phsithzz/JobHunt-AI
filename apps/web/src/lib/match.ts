import type { JobMatch } from '@jobhunt/shared';

/** "4 of 6 required · 1 of 2 preferred"; the preferred part only when the job lists any. */
export function coverageText(match: Pick<JobMatch, 'required' | 'preferred'>): string {
  const required = `${match.required.matched} of ${match.required.total} required`;
  if (match.preferred.total === 0) return required;
  return `${required} · ${match.preferred.matched} of ${match.preferred.total} preferred`;
}

/** The note shown when the api dropped citations to facts the AI was never shown. */
export function rejectedText(count: number): string | null {
  if (count === 0) return null;
  if (count === 1) return 'The AI cited 1 fact that does not exist; it was ignored.';
  return `The AI cited ${count} facts that do not exist; they were ignored.`;
}
