import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  COOKIE_SECURE: z.stringbool().default(false),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
  REFRESH_REUSE_GRACE_SECONDS: z.coerce.number().int().min(0).default(30),
  // How many proxies in front of the api may set X-Forwarded-For. 0: use the socket address,
  // because a header any client can send must not decide the rate-limit key.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),
  // Local LLM (Ollama). In Docker the api reaches the host at host.docker.internal.
  OLLAMA_URL: z.url().default('http://localhost:11434'),
  OLLAMA_MODEL: z.string().min(1).default('qwen3.5:4b-q4_K_M'),
  OLLAMA_NUM_CTX: z.coerce.number().int().min(2048).default(8192),
  OLLAMA_TIMEOUT_MS: z.coerce.number().int().positive().default(180_000),
  // Longest chat answer, in tokens (Ollama's num_predict).
  CHAT_NUM_PREDICT: z.coerce.number().int().min(64).default(1024),
  // off: no background loop (tests call runOnce() themselves)
  EXTRACTION_WORKER: z.enum(['on', 'off']).default('on'),
  // Interview reminders through FCM. The service-account key's path; unset or empty: push is off.
  FIREBASE_SERVICE_ACCOUNT_FILE: z
    .string()
    .optional()
    .transform((path) => path?.trim() || undefined),
  // The zone the reminder's "Wed 9 Dec, 10:00" is written in (the api has no user time zone).
  REMINDER_TIME_ZONE: z.string().default('Asia/Bangkok').refine(isTimeZone, 'Unknown time zone'),
  // off: no reminder loop (tests call runOnce() themselves)
  REMINDER_WORKER: z.enum(['on', 'off']).default('on'),
});

function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export type Env = z.infer<typeof envSchema>;

/** Used by ConfigModule: the app refuses to start with a missing or weak setting. */
export function validateEnv(config: Record<string, unknown>): Env {
  const result = envSchema.safeParse(config);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid environment: ${problems.join('; ')}`);
  }
  return result.data;
}
