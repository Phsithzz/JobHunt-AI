import { generateRefreshToken, hashRefreshToken } from './refresh-token.crypto';

describe('refresh token crypto', () => {
  it('generates 32 random bytes as base64url', () => {
    expect(generateRefreshToken()).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('never repeats a token', () => {
    const tokens = new Set(Array.from({ length: 100 }, () => generateRefreshToken()));
    expect(tokens.size).toBe(100);
  });

  it('hashes with SHA-256 to hex', () => {
    expect(hashRefreshToken('a')).toBe(
      'ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb',
    );
  });
});
