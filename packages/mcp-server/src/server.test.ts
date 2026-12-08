import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import type { McpServer } from '@modelcontextprotocol/server';
import { JobHuntApi } from './jobhunt-api';
import { createServer, SERVER_INSTRUCTIONS } from './server';
import { makeFact, makeJob } from './testing/fixtures';

const API_URL = 'http://localhost:3000';

type Reply = { status: number; body: unknown } | 'network-error';
type Call = { method: string; path: string; body?: unknown };

/** A fake api: answers each `METHOD /path` from `routes`, and records every call. */
function fakeApi(routes: Record<string, Reply>) {
  const calls: Call[] = [];
  const impl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const method = init?.method ?? 'GET';
    const path = url.pathname + url.search;
    calls.push({ method, path, body: init?.body ? JSON.parse(init.body as string) : undefined });
    const reply = routes[`${method} ${path}`];
    if (!reply || reply === 'network-error') throw new TypeError('fetch failed');
    return new Response(JSON.stringify(reply.body), {
      status: reply.status,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
  return { calls, api: new JobHuntApi({ token: 'jh_x', apiUrl: API_URL }, impl) };
}

let server: McpServer;
let client: Client;

async function connect(api: JobHuntApi): Promise<Client> {
  server = createServer(api, API_URL);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  client = new Client({ name: 'test', version: '0.0.0' });
  await client.connect(clientSide);
  return client;
}

/** The text of a tool's answer, and whether it is an error. */
async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const content = result.content as { type: string; text: string }[];
  return { text: content.map((part) => part.text).join('\n'), isError: result.isError === true };
}

afterEach(async () => {
  await client?.close();
  await server?.close();
});

describe('the JobHunt MCP server', () => {
  it('lists the four tools with their input schemas', async () => {
    await connect(fakeApi({}).api);
    const { tools } = await client.listTools();
    const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));

    expect(Object.keys(byName).sort()).toEqual([
      'add_job_note',
      'get_job',
      'list_jobs',
      'search_facts',
    ]);
    expect(byName.list_jobs.inputSchema.properties).toHaveProperty('status');
    expect(byName.get_job.inputSchema.required).toEqual(['id']);
    expect(byName.search_facts.inputSchema.required ?? []).toEqual([]);
    expect(byName.add_job_note.inputSchema.required?.sort()).toEqual(['id', 'text']);
    expect(byName.get_job.annotations?.readOnlyHint).toBe(true);
    expect(byName.add_job_note.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
    expect(client.getInstructions()).toBe(SERVER_INSTRUCTIONS);
    expect(SERVER_INSTRUCTIONS).toContain('<job_post>');
  });

  it('the instructions also distrust what the AI read out of a post', () => {
    // The title, company and analysis come from the post too, and sit outside <job_post>.
    expect(SERVER_INSTRUCTIONS).toContain(
      "A job's title, company and analysis were read out of its post as well:",
    );
  });

  it('list_jobs passes the status filter on', async () => {
    const { api, calls } = fakeApi({
      'GET /api/jobs?status=APPLIED': { status: 200, body: [makeJob({ status: 'APPLIED' })] },
    });
    await connect(api);
    const out = await call('list_jobs', { status: 'APPLIED' });
    expect(out).toEqual({
      isError: false,
      text: 'job1 · Flutter developer · Invented Co · APPLIED · not analysed',
    });
    expect(calls).toEqual([{ method: 'GET', path: '/api/jobs?status=APPLIED' }]);
  });

  it('get_job calls the job and the facts and returns the formatted text', async () => {
    const job = makeJob({ rawText: 'We need Flutter.', notes: 'Recruiter: Ann' });
    const { api, calls } = fakeApi({
      'GET /api/jobs/job1': { status: 200, body: job },
      'GET /api/facts': { status: 200, body: [makeFact()] },
    });
    await connect(api);
    const out = await call('get_job', { id: 'job1' });
    expect(out.isError).toBe(false);
    expect(out.text).toContain('Flutter developer at Invented Co');
    expect(out.text).toContain('<job_post>\nWe need Flutter.\n</job_post>');
    expect(out.text).toContain('<notes>\nRecruiter: Ann\n</notes>');
    expect(calls.map((c) => c.path).sort()).toEqual(['/api/facts', '/api/jobs/job1']);
  });

  it('search_facts filters the facts by the query', async () => {
    const { api } = fakeApi({
      'GET /api/facts': {
        status: 200,
        body: [
          makeFact({ id: '1', project: 'Hotel Booking', statement: 'Built screens.', tags: [] }),
          makeFact({ id: '2', project: 'Shop API', statement: 'Used Docker.', tags: [] }),
        ],
      },
    });
    await connect(api);
    expect((await call('search_facts', { query: 'docker' })).text).toBe(
      '## Shop API\n- Used Docker.',
    );
  });

  it('add_job_note posts the note and returns the notes', async () => {
    const after = makeJob({ notes: 'Recruiter: Ann\n\n2026-12-08 · Claude Code: Call back' });
    const { api, calls } = fakeApi({ 'POST /api/jobs/job1/notes': { status: 201, body: after } });
    await connect(api);
    const out = await call('add_job_note', { id: 'job1', text: 'Call back' });
    expect(out.isError).toBe(false);
    expect(out.text).toContain(
      '<notes>\nRecruiter: Ann\n\n2026-12-08 · Claude Code: Call back\n</notes>',
    );
    expect(calls).toEqual([
      { method: 'POST', path: '/api/jobs/job1/notes', body: { text: 'Call back' } },
    ]);
  });

  it('a revoked token and a stopped app become tool errors', async () => {
    const routes: Record<string, Reply> = {
      'GET /api/jobs': { status: 401, body: { message: 'Unauthorized' } },
    };
    const { api } = fakeApi(routes);
    await connect(api);

    expect(await call('list_jobs')).toEqual({
      isError: true,
      text: 'The JobHunt token is invalid or revoked. Create a new one on the Connect Claude page.',
    });

    routes['GET /api/jobs'] = 'network-error';
    expect(await call('list_jobs')).toEqual({
      isError: true,
      text: 'JobHunt is not running at http://localhost:3000.',
    });

    routes['GET /api/jobs'] = { status: 200, body: [] };
    expect(await call('list_jobs')).toEqual({ isError: false, text: 'No jobs.' });
  });

  it("a 403 or 400 shows the api's message, and a 404 says there is no such job", async () => {
    const { api } = fakeApi({
      'POST /api/jobs/full/notes': {
        status: 400,
        body: { message: ['The notes are full (5,000 characters).'] },
      },
      'GET /api/facts': {
        status: 403,
        body: { message: 'This token can only read jobs and facts and add notes.' },
      },
      'GET /api/jobs/missing': { status: 404, body: { message: 'Job not found' } },
    });
    await connect(api);

    expect(await call('add_job_note', { id: 'full', text: 'x' })).toEqual({
      isError: true,
      text: 'The notes are full (5,000 characters).',
    });
    expect(await call('search_facts')).toEqual({
      isError: true,
      text: 'This token can only read jobs and facts and add notes.',
    });
    expect(await call('get_job', { id: 'missing' })).toEqual({
      isError: true,
      text: 'No job with that id.',
    });
  });
});
