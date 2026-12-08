import { createHash } from 'node:crypto';
import { generateAccessToken, hashAccessToken } from './access-token.crypto';

describe('access token crypto', () => {
  it('a token is jh_ plus 43 base64url characters, and its prefix is the 8 after jh_', () => {
    const { token, prefix } = generateAccessToken();
    expect(token).toMatch(/^jh_[A-Za-z0-9_-]{43}$/);
    expect(prefix).toBe(token.slice(3, 11));
  });

  it('the hash is the SHA-256 hex of the whole token', () => {
    const { token, tokenHash } = generateAccessToken();
    expect(tokenHash).toBe(createHash('sha256').update(token).digest('hex'));
    expect(hashAccessToken(token)).toBe(tokenHash);
  });

  it('never repeats a token', () => {
    const tokens = new Set(Array.from({ length: 100 }, () => generateAccessToken().token));
    expect(tokens.size).toBe(100);
  });
});
