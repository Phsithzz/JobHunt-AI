import type { NestExpressApplication } from '@nestjs/platform-express';
import { createdAccessTokenSchema, jobSchema } from '@jobhunt/shared';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { createTestApp, resetDb } from './support/test-app';

type Agent = ReturnType<typeof request.agent>;

const FULL = 'The notes are full (5,000 characters).';
// "YYYY-MM-DD · Claude Code: " is always 26 characters, whatever the date.
const TOKEN_LINE_START = 26;

describe('job notes (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let alice: Agent;
  let bob: Agent;
  let token: string;

  const server = () => app.getHttpServer();

  async function signedIn(email: string): Promise<Agent> {
    const agent = request.agent(server());
    await agent
      .post('/api/auth/register')
      .send({ email, password: 'correct horse battery' })
      .expect(201);
    return agent;
  }

  async function newJob(agent: Agent, notes?: string): Promise<string> {
    const res = await agent
      .post('/api/jobs')
      .send({ title: 'Flutter developer', company: 'Invented Co', notes })
      .expect(201);
    return (res.body as { id: string }).id;
  }

  const viaToken = (id: string, text: string) =>
    request(server())
      .post(`/api/jobs/${id}/notes`)
      .set({ authorization: `Bearer ${token}` })
      .send({ text });

  const notesOf = async (id: string) =>
    (await prisma.job.findUniqueOrThrow({ where: { id } })).notes;

  beforeEach(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDb(prisma);
    alice = await signedIn('alice@example.com');
    bob = await signedIn('bob@example.com');
    token = createdAccessTokenSchema.parse(
      (await alice.post('/api/tokens').send({ name: 'Claude Code' }).expect(201)).body,
    ).token;
  });

  afterEach(async () => {
    await app.close();
  });

  it('appends a dated line with the token name, after a blank line', async () => {
    const id = await newJob(alice, 'Recruiter: Ann');
    const res = await viaToken(id, '  Interview Friday 10:00 ').expect(201);
    expect(jobSchema.parse(res.body).notes).toMatch(
      /^Recruiter: Ann\n\n\d{4}-\d{2}-\d{2} · Claude Code: Interview Friday 10:00$/,
    );

    const empty = await newJob(alice);
    await viaToken(empty, 'First note').expect(201);
    expect(await notesOf(empty)).toMatch(/^\d{4}-\d{2}-\d{2} · Claude Code: First note$/);
  });

  it('a cookie session appends a line with the date only', async () => {
    const id = await newJob(alice);
    await alice.post(`/api/jobs/${id}/notes`).send({ text: 'Checked the salary' }).expect(201);
    expect(await notesOf(id)).toMatch(/^\d{4}-\d{2}-\d{2}: Checked the salary$/);
  });

  it('a note that lands exactly on 5,000 characters is accepted', async () => {
    const text = 'x'.repeat(10);
    const exact = 5_000 - 2 - (TOKEN_LINE_START + text.length);
    const id = await newJob(alice, 'n'.repeat(exact));
    await viaToken(id, text).expect(201);
    expect((await notesOf(id))?.length).toBe(5_000);

    const over = await newJob(alice, 'n'.repeat(exact + 1));
    const refused = await viaToken(over, text).expect(400);
    expect(refused.body.message).toEqual([FULL]);
    expect(await notesOf(over)).toBe('n'.repeat(exact + 1));
  });

  it('an append keeps notes edited after the job was read', async () => {
    const id = await newJob(alice, 'First');
    await request(server())
      .get(`/api/jobs/${id}`)
      .set({ authorization: `Bearer ${token}` });
    await alice.patch(`/api/jobs/${id}`).send({ notes: 'Edited in the web app' }).expect(200);
    await viaToken(id, 'Added by Claude').expect(201);
    expect(await notesOf(id)).toMatch(
      /^Edited in the web app\n\n.* · Claude Code: Added by Claude$/,
    );
  });

  it("another user's job is 404; a blank or 1,001-character note is 400", async () => {
    const bobsJob = await newJob(bob);
    await viaToken(bobsJob, 'Hello').expect(404);
    expect(await notesOf(bobsJob)).toBeNull();

    const id = await newJob(alice);
    await viaToken(id, '   ').expect(400);
    await viaToken(id, 'x'.repeat(1_001)).expect(400);
    expect(await notesOf(id)).toBeNull();
  });

  it('notes share the per-user limit between the token and the cookie', async () => {
    const id = await newJob(alice);
    for (let i = 0; i < 30; i++) await viaToken(id, `n${i}`).expect(201);
    await alice.post(`/api/jobs/${id}/notes`).send({ text: 'one more' }).expect(429);
  });
});
