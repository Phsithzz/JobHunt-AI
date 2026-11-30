// Pure helpers for proxy.ts. No Next.js imports, so they are easy to test.

/** Same names the api uses (apps/api/src/auth/auth-cookies.ts). */
export const ACCESS_COOKIE = 'access_token';
export const REFRESH_COOKIE = 'refresh_token';

/**
 * The `exp` claim (seconds) of a JWT, read without verifying the signature. That is fine here:
 * the web app only uses it to decide *when* to refresh; the api verifies every token it gets.
 */
export function accessTokenExpiresAt(token: string): number | null {
  const payload = token.split('.')[1];
  if (!payload) return null;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const { exp } = JSON.parse(json) as { exp?: unknown };
    return typeof exp === 'number' ? exp : null;
  } catch {
    return null;
  }
}

/** Refresh when the access token is missing, unreadable, or expires within `skewSeconds`. */
export function shouldRefresh(
  accessToken: string | undefined,
  nowSeconds: number,
  skewSeconds = 60,
): boolean {
  if (!accessToken) return true;
  const exp = accessTokenExpiresAt(accessToken);
  return exp === null || exp - nowSeconds < skewSeconds;
}

/**
 * What a POST /api/auth/refresh status means. Only a 401 says the session is gone; a 429 or a 5xx
 * says nothing about the session, so the user must not be signed out for it.
 */
export function refreshOutcome(status: number): 'refreshed' | 'signed-out' | 'unavailable' {
  if (status >= 200 && status < 300) return 'refreshed';
  if (status === 401) return 'signed-out';
  return 'unavailable';
}

/** True when a Set-Cookie line deletes the cookie (Max-Age <= 0 or Expires in the past). */
function isDeletion(attributes: string[], now: number): boolean {
  for (const attribute of attributes) {
    const [key, ...rest] = attribute.trim().split('=');
    const value = rest.join('=');
    if (key.toLowerCase() === 'max-age' && Number(value) <= 0) return true;
    if (key.toLowerCase() === 'expires' && Date.parse(value) <= now) return true;
  }
  return false;
}

/**
 * The Cookie request header as it will be after the browser applies `setCookies`. proxy.ts uses
 * it so the page rendered in the same request already sees the refreshed token.
 */
export function applySetCookies(cookieHeader: string, setCookies: string[], now = Date.now()) {
  const cookies = new Map<string, string>();
  for (const pair of cookieHeader.split(';')) {
    const trimmed = pair.trim();
    if (!trimmed) continue;
    const separator = trimmed.indexOf('=');
    if (separator > 0) cookies.set(trimmed.slice(0, separator), trimmed.slice(separator + 1));
  }

  for (const line of setCookies) {
    const [nameValue, ...attributes] = line.split(';');
    const separator = nameValue.indexOf('=');
    if (separator <= 0) continue;
    const name = nameValue.slice(0, separator).trim();
    if (isDeletion(attributes, now)) cookies.delete(name);
    else cookies.set(name, nameValue.slice(separator + 1).trim());
  }

  return [...cookies].map(([name, value]) => `${name}=${value}`).join('; ');
}
