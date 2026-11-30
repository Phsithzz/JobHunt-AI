import type { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

export const AUTH_CONFIG = Symbol('AUTH_CONFIG');

export interface AuthConfig {
  accessSecret: string;
  accessTtlSeconds: number;
  refreshTtlDays: number;
  reuseGraceSeconds: number;
  cookieSecure: boolean;
}

export const authConfigProvider: Provider = {
  provide: AUTH_CONFIG,
  inject: [ConfigService],
  useFactory: (config: ConfigService<Env, true>): AuthConfig => ({
    accessSecret: config.get('JWT_ACCESS_SECRET', { infer: true }),
    accessTtlSeconds: config.get('ACCESS_TOKEN_TTL_SECONDS', { infer: true }),
    refreshTtlDays: config.get('REFRESH_TOKEN_TTL_DAYS', { infer: true }),
    reuseGraceSeconds: config.get('REFRESH_REUSE_GRACE_SECONDS', { infer: true }),
    cookieSecure: config.get('COOKIE_SECURE', { infer: true }),
  }),
};
