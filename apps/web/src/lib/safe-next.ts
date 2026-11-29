const DEFAULT_AFTER_SIGN_IN = '/jobs';

/**
 * Where to go after signing in. Only paths on this site are allowed, so a link such as
 * /login?next=https://evil.example cannot send the user to another site.
 */
export function safeNextPath(next: string | null | undefined): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return DEFAULT_AFTER_SIGN_IN;
  }
  return next;
}
