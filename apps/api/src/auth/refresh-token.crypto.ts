import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits. The raw value only ever lives in the user's cookie. */
export function generateRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * What the database stores. A plain SHA-256 is enough here (unlike passwords): the input is
 * random and long, so there is nothing to brute-force.
 */
export function hashRefreshToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
