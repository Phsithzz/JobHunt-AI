import {
  chatMessageListSchema,
  chatStreamEventSchema,
  type ChatStreamEvent,
} from '@jobhunt/shared';
import { api, goToLogin, sharedRefresh } from './browser';
import { ApiError, messageFrom } from './core';
import { parseSse } from './sse';

export interface ChatClientDeps {
  fetchImpl?: typeof fetch;
  /** Resolves null when the session was refreshed, otherwise with the refresh's error. */
  refresh: () => Promise<unknown>;
  onSessionExpired?: () => void;
}

const messagesPath = (jobId: string) => `/api/jobs/${encodeURIComponent(jobId)}/messages`;

const unexpected = (status: number, body?: unknown) =>
  new ApiError('The server sent an unexpected response.', 'invalid-response', status, body);

async function httpError(res: Response): Promise<ApiError> {
  const body: unknown = await res.json().catch(() => undefined);
  return new ApiError(messageFrom(body, res.status), 'http', res.status, body);
}

/**
 * The chat answer as a stream of events. Not `apiRequest`: that one reads the whole body and
 * gives up after 10 s, while an answer can take a minute. The 401 refresh mirrors the JSON api.
 */
export function createChatClient(deps: ChatClientDeps) {
  const fetchImpl = deps.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));

  async function post(jobId: string, content: string, signal: AbortSignal): Promise<Response> {
    try {
      return await fetchImpl(`/api/jobs/${encodeURIComponent(jobId)}/chat`, {
        method: 'POST',
        headers: { accept: 'text/event-stream', 'content-type': 'application/json' },
        body: JSON.stringify({ content }),
        signal,
        credentials: 'same-origin',
        cache: 'no-store',
      });
    } catch (error) {
      if (signal.aborted) throw error; // stopped by the user: not a failure
      throw new ApiError('Could not reach the server.', 'network', 0);
    }
  }

  async function* streamChat(
    jobId: string,
    content: string,
    options: { signal: AbortSignal },
  ): AsyncGenerator<ChatStreamEvent> {
    const { signal } = options;
    let res = await post(jobId, content, signal);
    if (res.status === 401) {
      const refreshError = await deps.refresh();
      if (refreshError) {
        // Only a 401 means the session is gone; a 429 or an outage must not sign the user out.
        const sessionGone = refreshError instanceof ApiError && refreshError.status === 401;
        if (!sessionGone) throw refreshError;
        deps.onSessionExpired?.();
        throw await httpError(res);
      }
      await res.body?.cancel();
      res = await post(jobId, content, signal);
    }
    if (!res.ok) throw await httpError(res);
    if (!res.body) throw unexpected(res.status);

    try {
      for await (const frame of parseSse(res.body)) {
        let data: unknown;
        try {
          data = JSON.parse(frame.data);
        } catch {
          throw unexpected(res.status, frame.data);
        }
        const parsed = chatStreamEventSchema.safeParse(data);
        if (!parsed.success) throw unexpected(res.status, data);
        yield parsed.data;
      }
    } catch (error) {
      if (signal.aborted || error instanceof ApiError) throw error;
      // The connection dropped mid-answer; the api keeps what was written as stopped.
      throw new ApiError('The connection to the server was lost.', 'network', 0);
    }
  }

  return { streamChat };
}

export const { streamChat } = createChatClient({
  refresh: sharedRefresh,
  onSessionExpired: goToLogin,
});

export const listMessages = (jobId: string, signal?: AbortSignal) =>
  api(messagesPath(jobId), { schema: chatMessageListSchema, signal });

export const clearMessages = (jobId: string) =>
  api<void>(messagesPath(jobId), { method: 'DELETE' });
