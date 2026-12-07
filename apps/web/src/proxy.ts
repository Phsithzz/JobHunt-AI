import { NextResponse, type NextRequest } from 'next/server';
import {
  ACCESS_COOKIE,
  applySetCookies,
  REFRESH_COOKIE,
  refreshOutcome,
  shouldRefresh,
} from '@/lib/session';
import { isProtectedPath } from '@/lib/protected-paths';

const AUTH_PAGES = new Set(['/login', '/register']);

/** Read at request time, so the Docker image works with any API_URL. */
function apiUrl(): string {
  return process.env.API_URL ?? 'http://localhost:3001';
}

type RefreshOutcome =
  | { kind: 'refreshed'; setCookies: string[] }
  | { kind: 'signed-out'; setCookies: string[] }
  | { kind: 'unreachable' };

async function refreshSession(request: NextRequest): Promise<RefreshOutcome> {
  const headers: Record<string, string> = { cookie: request.headers.get('cookie') ?? '' };
  const forwardedFor = request.headers.get('x-forwarded-for');
  if (forwardedFor) headers['x-forwarded-for'] = forwardedFor;
  try {
    const res = await fetch(`${apiUrl()}/api/auth/refresh`, {
      method: 'POST',
      headers,
      cache: 'no-store',
      signal: AbortSignal.timeout(5_000),
    });
    const outcome = refreshOutcome(res.status);
    // A 429 or 5xx says nothing about the session: keep the cookies and do not redirect.
    if (outcome === 'unavailable') return { kind: 'unreachable' };
    // On 401 the api sends cookies that clear the dead session; pass them on either way.
    return { kind: outcome, setCookies: res.headers.getSetCookie() };
  } catch {
    return { kind: 'unreachable' };
  }
}

function withCookies<T extends NextResponse>(response: T, setCookies: string[]): T {
  for (const line of setCookies) response.headers.append('set-cookie', line);
  return response;
}

/**
 * 1. /api/* goes to the Nest api, so the browser only ever talks to this origin.
 * 2. Page requests refresh an expired access token first (Server Components cannot set cookies).
 * 3. /jobs and /facts need a session; /login and /register send signed-in users to /jobs.
 * The api checks every request itself; this only decides where to send the user.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (pathname.startsWith('/api/')) {
    return NextResponse.rewrite(new URL(pathname + search, apiUrl()));
  }

  const now = Math.floor(Date.now() / 1000);
  const access = request.cookies.get(ACCESS_COOKIE)?.value;
  const hasRefresh = request.cookies.has(REFRESH_COOKIE);
  let signedIn = Boolean(access) && !shouldRefresh(access, now, 0);
  let setCookies: string[] = [];
  let apiDown = false;

  if (hasRefresh && shouldRefresh(access, now)) {
    const outcome = await refreshSession(request);
    if (outcome.kind === 'unreachable') {
      apiDown = true; // keep the cookies and do not redirect; the page shows the api error
    } else {
      signedIn = outcome.kind === 'refreshed';
      setCookies = outcome.setCookies;
    }
  }

  if (!apiDown && isProtectedPath(pathname) && !signedIn) {
    const login = new URL('/login', request.url);
    login.searchParams.set('next', pathname + search);
    return withCookies(NextResponse.redirect(login), setCookies);
  }
  if (!apiDown && AUTH_PAGES.has(pathname) && signedIn) {
    return withCookies(NextResponse.redirect(new URL('/jobs', request.url)), setCookies);
  }

  const headers = new Headers(request.headers);
  if (setCookies.length > 0) {
    headers.set('cookie', applySetCookies(request.headers.get('cookie') ?? '', setCookies));
  }
  return withCookies(NextResponse.next({ request: { headers } }), setCookies);
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
