import { createHash, randomBytes } from 'node:crypto';

/** Every personal access token starts with this, so it is easy to recognise (and to grep for). */
export const ACCESS_TOKEN_PREFIX = 'jh_';

/**
 * A new token: `jh_` + 256 random bits. The raw token is shown to the user once; the database
 * keeps its hash and a short prefix to tell tokens apart in the list.
 */
export function generateAccessToken(): { token: string; prefix: string; tokenHash: string } {
  const secret = randomBytes(32).toString('base64url');
  const token = ACCESS_TOKEN_PREFIX + secret;
  return { token, prefix: secret.slice(0, 8), tokenHash: hashAccessToken(token) };
}

/** A plain SHA-256 is enough: the token is random and long, so there is nothing to brute-force. */
export function hashAccessToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
