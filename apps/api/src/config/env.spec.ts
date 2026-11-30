import { validateEnv } from './env';

describe('validateEnv', () => {
  const minimal = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'x'.repeat(32) };

  it('fails fast when the JWT secret is missing', () => {
    expect(() => validateEnv({ DATABASE_URL: 'postgresql://x' })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects a JWT secret shorter than 32 characters', () => {
    expect(() => validateEnv({ ...minimal, JWT_ACCESS_SECRET: 'short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('fills in the defaults', () => {
    expect(validateEnv(minimal)).toMatchObject({
      NODE_ENV: 'development',
      PORT: 3001,
      COOKIE_SECURE: false,
      ACCESS_TOKEN_TTL_SECONDS: 900,
      REFRESH_TOKEN_TTL_DAYS: 7,
      REFRESH_REUSE_GRACE_SECONDS: 30,
      TRUST_PROXY_HOPS: 0, // X-Forwarded-For is ignored unless a trusted proxy is declared
    });
  });

  it('reads COOKIE_SECURE and PORT from strings', () => {
    expect(validateEnv({ ...minimal, COOKIE_SECURE: 'true', PORT: '4000' })).toMatchObject({
      COOKIE_SECURE: true,
      PORT: 4000,
    });
  });
});
