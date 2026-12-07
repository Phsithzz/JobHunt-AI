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
      OLLAMA_URL: 'http://localhost:11434',
      OLLAMA_MODEL: 'qwen3.5:4b-q4_K_M',
      OLLAMA_NUM_CTX: 8192,
      OLLAMA_TIMEOUT_MS: 180000,
      EXTRACTION_WORKER: 'on',
    });
  });

  it('CHAT_NUM_PREDICT defaults to 1024 and rejects 10', () => {
    expect(validateEnv(minimal).CHAT_NUM_PREDICT).toBe(1024);
    expect(validateEnv({ ...minimal, CHAT_NUM_PREDICT: '512' }).CHAT_NUM_PREDICT).toBe(512);
    expect(() => validateEnv({ ...minimal, CHAT_NUM_PREDICT: '10' })).toThrow(/CHAT_NUM_PREDICT/);
  });

  it('only accepts on or off for EXTRACTION_WORKER', () => {
    expect(() => validateEnv({ ...minimal, EXTRACTION_WORKER: 'maybe' })).toThrow(
      /EXTRACTION_WORKER/,
    );
  });

  it('reads COOKIE_SECURE and PORT from strings', () => {
    expect(validateEnv({ ...minimal, COOKIE_SECURE: 'true', PORT: '4000' })).toMatchObject({
      COOKIE_SECURE: true,
      PORT: 4000,
    });
  });
});
