import { JobHuntApi, JobHuntApiError } from './jobhunt-api';
import { makeFact, makeJob } from './testing/fixtures';

type Call = { url: string; init: RequestInit };

/** A fake fetch that records each call and answers with `status` and `body`. */
function fakeFetch(status: number, body: unknown) {
  const calls: Call[] = [];
  const impl = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: url instanceof Request ? url.url : url.toString(), init: init ?? {} });
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return { calls, impl };
}

const config = { token: 'jh_x', apiUrl: 'http://localhost:3000' };

async function errorOf(promise: Promise<unknown>): Promise<JobHuntApiError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof JobHuntApiError) return error;
    throw error;
  }
  throw new Error('expected a JobHuntApiError');
}

describe('JobHuntApi', () => {
  it('sends the bearer token and reads through /api', async () => {
    const fetch = fakeFetch(200, [makeJob({ status: 'APPLIED' })]);
    const api = new JobHuntApi(config, fetch.impl);

    const jobs = await api.listJobs('APPLIED');

    expect(jobs).toHaveLength(1);
    expect(fetch.calls).toHaveLength(1);
    const [call] = fetch.calls;
    expect(call.url).toBe('http://localhost:3000/api/jobs?status=APPLIED');
    const headers = new Headers(call.init.headers);
    expect(headers.get('authorization')).toBe('Bearer jh_x');
    expect(headers.get('cookie')).toBeNull();
  });

  it('reads one job, the facts and me, and posts a note', async () => {
    const job = makeJob({ notes: '2026-12-08 · Claude Code: Hi' });
    const jobFetch = fakeFetch(200, job);
    expect(await new JobHuntApi(config, jobFetch.impl).getJob('job 1')).toEqual(job);
    expect(jobFetch.calls[0].url).toBe('http://localhost:3000/api/jobs/job%201');

    const factFetch = fakeFetch(200, [makeFact()]);
    expect(await new JobHuntApi(config, factFetch.impl).listFacts()).toHaveLength(1);
    expect(factFetch.calls[0].url).toBe('http://localhost:3000/api/facts');

    const meFetch = fakeFetch(200, { user: { id: 'u1', email: 'a@example.com' } });
    expect(await new JobHuntApi(config, meFetch.impl).me()).toEqual({ email: 'a@example.com' });
    expect(meFetch.calls[0].url).toBe('http://localhost:3000/api/auth/me');

    const noteFetch = fakeFetch(201, job);
    await new JobHuntApi(config, noteFetch.impl).addNote('job1', 'Hi');
    const [post] = noteFetch.calls;
    expect(post.url).toBe('http://localhost:3000/api/jobs/job1/notes');
    expect(post.init.method).toBe('POST');
    expect(JSON.parse(post.init.body as string)).toEqual({ text: 'Hi' });
    expect(new Headers(post.init.headers).get('content-type')).toBe('application/json');
  });

  it('maps 401, 403, 404, 400 and a network failure to error kinds', async () => {
    const kindOf = async (status: number, body: unknown) =>
      errorOf(new JobHuntApi(config, fakeFetch(status, body).impl).listFacts());

    expect((await kindOf(401, { message: 'Unauthorized' })).kind).toBe('unauthorized');
    const forbidden = await kindOf(403, { message: 'This token can only read jobs.' });
    expect(forbidden).toMatchObject({
      kind: 'forbidden',
      message: 'This token can only read jobs.',
    });
    expect((await kindOf(404, { message: 'Job not found' })).kind).toBe('not-found');
    const full = await kindOf(400, { message: ['The notes are full (5,000 characters).'] });
    expect(full).toMatchObject({
      kind: 'bad-request',
      message: 'The notes are full (5,000 characters).',
    });

    const down = (async () => {
      throw new TypeError('fetch failed');
    }) as typeof fetch;
    expect((await errorOf(new JobHuntApi(config, down).listFacts())).kind).toBe('unreachable');
  });

  it('rejects an answer that does not fit the shared schema', async () => {
    const api = new JobHuntApi(config, fakeFetch(200, [{ id: 'job1' }]).impl);
    expect((await errorOf(api.listJobs())).kind).toBe('invalid-response');
  });
});
