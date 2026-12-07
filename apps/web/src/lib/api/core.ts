import type { ZodType } from 'zod';

export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'invalid-response';

/** Every failure of an api call, so the UI can branch on `kind` and `status`. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly kind: ApiErrorKind,
    /** HTTP status; 0 when no response arrived. */
    readonly status: number,
    readonly body: unknown = undefined,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface RequestOptions<T> {
  method?: string;
  /** Sent as JSON. */
  body?: unknown;
  /** Validates the response; without it the parsed JSON is returned as is. */
  schema?: ZodType<T>;
  headers?: HeadersInit;
  signal?: AbortSignal;
  timeoutMs?: number;
  credentials?: RequestCredentials;
  fetchImpl?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 10_000;

/** Nest sends `message` as a string, or as a list for validation errors. */
export function messageFrom(body: unknown, status: number): string {
  const message = (body as { message?: unknown } | undefined)?.message;
  if (typeof message === 'string') return message;
  if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  // No message from the api: usually the proxy answering for an api that is down.
  if (status >= 500) return 'The server is not responding. Please try again.';
  return `Request failed (${status})`;
}

export async function apiRequest<T>(
  baseUrl: string,
  path: string,
  options: RequestOptions<T> = {},
): Promise<T> {
  const { method = 'GET', body, schema, signal, credentials } = options;
  const fetchImpl = options.fetchImpl ?? fetch;
  const timeout = AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const headers = new Headers(options.headers);
  headers.set('accept', 'application/json');
  if (body !== undefined) headers.set('content-type', 'application/json');

  let res: Response;
  try {
    res = await fetchImpl(baseUrl + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      credentials,
      cache: 'no-store',
    });
  } catch (error) {
    if (signal?.aborted) throw error; // cancelled by the caller (e.g. TanStack Query): not a failure
    if (timeout.aborted) throw new ApiError('The server took too long to answer.', 'timeout', 0);
    throw new ApiError('Could not reach the server.', 'network', 0);
  }

  if (res.status === 204) return undefined as T;
  const data: unknown = await res.json().catch(() => undefined);
  if (!res.ok) throw new ApiError(messageFrom(data, res.status), 'http', res.status, data);
  if (!schema) return data as T;

  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new ApiError(
      'The server sent an unexpected response.',
      'invalid-response',
      res.status,
      data,
    );
  }
  return parsed.data;
}
