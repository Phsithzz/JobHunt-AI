import type { CookieOptions, Response } from 'express';
import type { AuthConfig } from './auth.config';
import type { AuthTokens } from './token.service';

export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

const DAY_MS = 24 * 60 * 60 * 1000;

// Path=/ for both: the web app's proxy refreshes on page requests, so it must see the refresh cookie.
function baseOptions(config: AuthConfig): CookieOptions {
  return { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' };
}

export function setAuthCookies(res: Response, tokens: AuthTokens, config: AuthConfig): void {
  res.cookie(ACCESS_COOKIE, tokens.accessToken, {
    ...baseOptions(config),
    maxAge: config.accessTtlSeconds * 1000,
  });
  res.cookie(REFRESH_COOKIE, tokens.refreshToken, {
    ...baseOptions(config),
    maxAge: config.refreshTtlDays * DAY_MS,
  });
}

export function clearAuthCookies(res: Response, config: AuthConfig): void {
  res.clearCookie(ACCESS_COOKIE, baseOptions(config));
  res.clearCookie(REFRESH_COOKIE, baseOptions(config));
}
