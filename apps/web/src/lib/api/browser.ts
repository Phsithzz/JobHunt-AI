import { ApiError, apiRequest, type RequestOptions } from './core';

export interface BrowserApiDeps {
  fetchImpl?: typeof fetch;
  /** Called when the session cannot be refreshed any more. */
  onSessionExpired?: () => void;
}

export type BrowserApi = <T>(path: string, options?: RequestOptions<T>) => Promise<T>;

/**
 * Same-origin calls to /api/* (proxy.ts forwards them). A 401 means the access token expired
 * while the page was open: refresh once, shared by every request that failed at the same time,
 * then retry. The fetch version of an axios refresh interceptor.
 */
export function createBrowserApi(deps: BrowserApiDeps = {}): BrowserApi {
  /** null: refreshed. Otherwise the refresh's own error. */
  let refreshing: Promise<unknown> | null = null;

  const refreshOnce = () =>
    (refreshing ??= apiRequest('', '/api/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
      fetchImpl: deps.fetchImpl,
    })
      .then(
        () => null,
        (error: unknown) => error,
      )
      .finally(() => {
        refreshing = null;
      }));

  return async function request<T>(path: string, options: RequestOptions<T> = {}): Promise<T> {
    const send = () =>
      apiRequest<T>('', path, {
        ...options,
        credentials: 'same-origin',
        fetchImpl: deps.fetchImpl ?? options.fetchImpl,
      });
    try {
      return await send();
    } catch (error) {
      const expired = error instanceof ApiError && error.status === 401;
      // A 401 from /api/auth/* (wrong password, no session) is an answer, not an expired token.
      if (!expired || path.startsWith('/api/auth/')) throw error;
      const refreshError = await refreshOnce();
      if (refreshError) {
        // Only a 401 means the session is gone; a 429 or an outage must not sign the user out.
        const sessionGone = refreshError instanceof ApiError && refreshError.status === 401;
        if (!sessionGone) throw refreshError;
        deps.onSessionExpired?.();
        throw error;
      }
      return send();
    }
  };
}

export const api = createBrowserApi({
  onSessionExpired: () => {
    // A full page load on purpose: it also drops every cached query of the old session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
  },
});
