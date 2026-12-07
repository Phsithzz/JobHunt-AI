import { ApiError, apiRequest, type RequestOptions } from './core';

export interface BrowserApiDeps {
  fetchImpl?: typeof fetch;
  /** Shared with other clients (the chat stream), so they all wait on the same refresh. */
  refresh?: () => Promise<unknown>;
  /** Called when the session cannot be refreshed any more. */
  onSessionExpired?: () => void;
}

export type BrowserApi = <T>(path: string, options?: RequestOptions<T>) => Promise<T>;

/**
 * Refreshes the session once, however many calls ask at the same time. Resolves null when
 * refreshed, otherwise with the refresh's own error.
 */
export function createRefresher(fetchImpl?: typeof fetch): () => Promise<unknown> {
  let refreshing: Promise<unknown> | null = null;
  return () =>
    (refreshing ??= apiRequest('', '/api/auth/refresh', {
      method: 'POST',
      credentials: 'same-origin',
      fetchImpl,
    })
      .then(
        () => null,
        (error: unknown) => error,
      )
      .finally(() => {
        refreshing = null;
      }));
}

/**
 * Same-origin calls to /api/* (proxy.ts forwards them). A 401 means the access token expired
 * while the page was open: refresh once, shared by every request that failed at the same time,
 * then retry. The fetch version of an axios refresh interceptor.
 */
export function createBrowserApi(deps: BrowserApiDeps = {}): BrowserApi {
  const refreshOnce = deps.refresh ?? createRefresher(deps.fetchImpl);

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

/** One refresh for the whole page: the JSON api and the chat stream share it. */
export const sharedRefresh = createRefresher();

export function goToLogin(): void {
  // A full page load on purpose: it also drops every cached query of the old session.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/login?next=${encodeURIComponent(window.location.pathname)}`);
}

export const api = createBrowserApi({ refresh: sharedRefresh, onSessionExpired: goToLogin });
