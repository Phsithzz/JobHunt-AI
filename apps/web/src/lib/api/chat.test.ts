import type { ChatStreamEvent } from '@jobhunt/shared';
import { createChatClient } from './chat';
import { ApiError } from './core';

const STARTED: ChatStreamEvent = {
  type: 'started',
  userMessage: {
    id: 'm1',
    role: 'USER',
    content: 'Hi',
    status: 'DONE',
    error: null,
    usage: null,
    createdAt: '2026-12-01T10:00:00.000Z',
  },
  assistantMessageId: 'm2',
};

const sse = (...events: unknown[]) =>
  new Response(events.map((e) => `event: x\ndata: ${JSON.stringify(e)}\n\n`).join(''), {
    headers: { 'content-type': 'text/event-stream' },
  });
const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function fetchReturning(...responses: Array<() => Response>) {
  const mock = jest.fn(async () => {
    const next = responses.shift();
    if (!next) throw new Error('unexpected request');
    return next();
  });
  return { fetchImpl: mock as unknown as typeof fetch, mock };
}

async function collect(events: AsyncIterable<ChatStreamEvent>): Promise<ChatStreamEvent[]> {
  const all: ChatStreamEvent[] = [];
  for await (const event of events) all.push(event);
  return all;
}

const signal = () => new AbortController().signal;

describe('createChatClient', () => {
  it('streamChat yields validated events', async () => {
    const { fetchImpl, mock } = fetchReturning(() =>
      sse(STARTED, { type: 'delta', text: 'สวัส' }, { type: 'delta', text: 'ดี' }),
    );
    const client = createChatClient({ fetchImpl, refresh: jest.fn() });

    const events = await collect(client.streamChat('j1', 'Hi', { signal: signal() }));

    expect(events.map((e) => e.type)).toEqual(['started', 'delta', 'delta']);
    const [url, init] = mock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/jobs/j1/chat');
    expect(init).toMatchObject({ method: 'POST', body: '{"content":"Hi"}' });
    expect(new Headers(init.headers).get('accept')).toBe('text/event-stream');
  });

  it('refreshes once on a 401 and retries', async () => {
    const { fetchImpl, mock } = fetchReturning(
      () => json({ message: 'Unauthorized' }, 401),
      () => sse(STARTED),
    );
    const refresh = jest.fn().mockResolvedValue(null);
    const client = createChatClient({ fetchImpl, refresh });

    const events = await collect(client.streamChat('j1', 'Hi', { signal: signal() }));

    expect(events).toEqual([STARTED]);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it("throws ApiError with the api's message on 409", async () => {
    const { fetchImpl } = fetchReturning(() =>
      json({ message: 'An answer is still being written' }, 409),
    );
    const client = createChatClient({ fetchImpl, refresh: jest.fn() });

    const error = await collect(client.streamChat('j1', 'Hi', { signal: signal() })).catch(
      (e: unknown) => e,
    );

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message: 'An answer is still being written', status: 409 });
  });

  it('signs out when the refresh says 401', async () => {
    const { fetchImpl, mock } = fetchReturning(() => json({ message: 'Unauthorized' }, 401));
    const refresh = jest.fn().mockResolvedValue(new ApiError('Unauthorized', 'http', 401));
    const onSessionExpired = jest.fn();
    const client = createChatClient({ fetchImpl, refresh, onSessionExpired });

    await expect(
      collect(client.streamChat('j1', 'Hi', { signal: signal() })),
    ).rejects.toMatchObject({ status: 401 });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('a frame that is not a known event is an invalid-response error', async () => {
    const { fetchImpl } = fetchReturning(() => sse({ type: 'mystery' }));
    const client = createChatClient({ fetchImpl, refresh: jest.fn() });

    await expect(
      collect(client.streamChat('j1', 'Hi', { signal: signal() })),
    ).rejects.toMatchObject({ kind: 'invalid-response' });
  });
});
