import { createBrowserApi } from './browser';
import { ApiError } from './core';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
const unauthorized = () => json({ message: 'Unauthorized' }, 401);

/** A fetch mock that answers by path, so the order of calls can be checked. */
function routes(handlers: Record<string, Array<() => Response>>) {
  const calls: string[] = [];
  const mock = jest.fn(async (url: string) => {
    calls.push(url);
    const next = handlers[url]?.shift();
    if (!next) throw new Error(`unexpected request to ${url}`);
    return next();
  });
  return { fetchImpl: mock as unknown as typeof fetch, mock, calls };
}

describe('createBrowserApi', () => {
  it('retries once after a successful refresh', async () => {
    const { fetchImpl, calls } = routes({
      '/api/jobs': [unauthorized, () => json([])],
      '/api/auth/refresh': [() => json({ user: { id: 'u1', email: 'a@b.co' } })],
    });
    const api = createBrowserApi({ fetchImpl });

    await expect(api('/api/jobs')).resolves.toEqual([]);
    expect(calls).toEqual(['/api/jobs', '/api/auth/refresh', '/api/jobs']);
  });

  it('two concurrent 401s share a single refresh', async () => {
    const { fetchImpl, calls } = routes({
      '/api/jobs': [unauthorized, () => json([])],
      '/api/jobs/j1': [unauthorized, () => json({ id: 'j1' })],
      '/api/auth/refresh': [() => json({ user: { id: 'u1', email: 'a@b.co' } })],
    });
    const api = createBrowserApi({ fetchImpl });

    await Promise.all([api('/api/jobs'), api('/api/jobs/j1')]);

    expect(calls.filter((url) => url === '/api/auth/refresh')).toHaveLength(1);
  });

  it('calls onSessionExpired when the refresh fails', async () => {
    const { fetchImpl } = routes({
      '/api/jobs': [unauthorized],
      '/api/auth/refresh': [unauthorized],
    });
    const onSessionExpired = jest.fn();
    const api = createBrowserApi({ fetchImpl, onSessionExpired });

    await expect(api('/api/jobs')).rejects.toMatchObject({ status: 401 });
    expect(onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('keeps the session when the refresh fails for another reason', async () => {
    const { fetchImpl } = routes({
      '/api/jobs': [unauthorized],
      '/api/auth/refresh': [() => json({ message: 'ThrottlerException: Too Many Requests' }, 429)],
    });
    const onSessionExpired = jest.fn();
    const api = createBrowserApi({ fetchImpl, onSessionExpired });

    await expect(api('/api/jobs')).rejects.toMatchObject({ status: 429 });
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('does not refresh for /api/auth/login', async () => {
    const { fetchImpl, calls } = routes({
      '/api/auth/login': [() => json({ message: 'Invalid email or password' }, 401)],
    });
    const onSessionExpired = jest.fn();
    const api = createBrowserApi({ fetchImpl, onSessionExpired });

    const error = await api('/api/auth/login', { method: 'POST' }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).message).toBe('Invalid email or password');
    expect(calls).toEqual(['/api/auth/login']);
    expect(onSessionExpired).not.toHaveBeenCalled();
  });

  it('sends cookies with same-origin requests', async () => {
    const { fetchImpl, mock } = routes({ '/api/jobs': [() => json([])] });

    await createBrowserApi({ fetchImpl })('/api/jobs');

    expect((mock.mock.calls[0] as unknown[])[1]).toMatchObject({ credentials: 'same-origin' });
  });
});
