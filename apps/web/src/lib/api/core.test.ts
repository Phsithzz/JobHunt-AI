import { z } from 'zod';
import { ApiError, apiRequest } from './core';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** A fetch that never answers, but rejects with the signal's reason when it is aborted. */
const hangingFetch = (): typeof fetch =>
  ((_input: RequestInfo | URL, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => reject(init.signal!.reason));
    })) as typeof fetch;

async function caught(promise: Promise<unknown>): Promise<ApiError> {
  try {
    await promise;
  } catch (error) {
    return error as ApiError;
  }
  throw new Error('expected the request to fail');
}

describe('apiRequest', () => {
  const schema = z.object({ id: z.string() });

  it('parses a JSON body with the schema', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(json({ id: 'j1', extra: 'dropped' }));

    await expect(apiRequest('http://api', '/api/jobs/j1', { schema, fetchImpl })).resolves.toEqual({
      id: 'j1',
    });
    expect(fetchImpl).toHaveBeenCalledWith('http://api/api/jobs/j1', expect.anything());
  });

  it("throws ApiError kind 'http' with status and message on 409", async () => {
    const fetchImpl = jest
      .fn()
      .mockResolvedValue(json({ message: 'Email already registered' }, 409));

    const error = await caught(apiRequest('', '/api/auth/register', { fetchImpl }));

    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ kind: 'http', status: 409, message: 'Email already registered' });
  });

  it('uses the first message when the API returns a list', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(json({ message: ['password: Too small'] }, 400));

    const error = await caught(apiRequest('', '/api/auth/register', { fetchImpl }));

    expect(error.message).toBe('password: Too small');
  });

  it('falls back to the status when a 4xx body has no message', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response('oops', { status: 418 }));

    const error = await caught(apiRequest('', '/api/jobs', { fetchImpl }));

    expect(error.message).toBe('Request failed (418)');
  });

  it('says the server is not responding for a 5xx without a message', async () => {
    // e.g. the web app's proxy answering 500 because the api is down
    const fetchImpl = jest.fn().mockResolvedValue(new Response('Internal Error', { status: 500 }));

    const error = await caught(apiRequest('', '/api/jobs', { fetchImpl }));

    expect(error).toMatchObject({ kind: 'http', status: 500 });
    expect(error.message).toBe('The server is not responding. Please try again.');
  });

  it("throws kind 'invalid-response' when the body does not match the schema", async () => {
    const fetchImpl = jest.fn().mockResolvedValue(json({ id: 42 }));

    const error = await caught(apiRequest('', '/api/jobs/j1', { schema, fetchImpl }));

    expect(error).toMatchObject({ kind: 'invalid-response', status: 200 });
  });

  it('returns undefined for 204', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(new Response(null, { status: 204 }));

    await expect(
      apiRequest('', '/api/jobs/j1', { method: 'DELETE', fetchImpl }),
    ).resolves.toBeUndefined();
  });

  it('sends JSON with a content-type header', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(json({ id: 'j1' }, 201));

    await apiRequest('', '/api/jobs', { method: 'POST', body: { title: 'Dev' }, fetchImpl });

    const [, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{"title":"Dev"}');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
  });

  it("throws kind 'timeout' after timeoutMs", async () => {
    const fetchImpl = hangingFetch();

    const error = await caught(apiRequest('', '/api/jobs', { fetchImpl, timeoutMs: 20 }));

    expect(error).toMatchObject({ kind: 'timeout', status: 0 });
  });

  it("throws kind 'network' when fetch rejects", async () => {
    const fetchImpl = jest.fn().mockRejectedValue(new TypeError('fetch failed'));

    const error = await caught(apiRequest('', '/api/jobs', { fetchImpl }));

    expect(error).toMatchObject({ kind: 'network', status: 0 });
  });

  it('lets a cancellation by the caller through as an AbortError', async () => {
    const controller = new AbortController();
    const fetchImpl = hangingFetch();

    const pending = apiRequest('', '/api/jobs', { fetchImpl, signal: controller.signal });
    controller.abort();

    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
