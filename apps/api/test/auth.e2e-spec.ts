import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { authResponseSchema } from '@jobhunt/shared';
import request from 'supertest';
import type { PrismaService } from '../src/prisma/prisma.service';
import { cookieValue, setCookieLine } from './support/cookies';
import { createTestApp, resetDb } from './support/test-app';

const PASSWORD = 'correct horse battery';

describe('auth (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeEach(async () => {
    ({ app, prisma } = await createTestApp()); // a fresh app also resets the rate limiter
    await resetDb(prisma);
  });

  afterEach(async () => {
    await app.close();
  });

  const register = (agent: ReturnType<typeof request.agent>, email = 'alice@example.com') =>
    agent.post('/api/auth/register').send({ email, password: PASSWORD });

  it('register sets both cookies and returns the user', async () => {
    const res = await register(request.agent(app.getHttpServer())).expect(201);

    expect(authResponseSchema.parse(res.body).user.email).toBe('alice@example.com');
    for (const name of ['access_token', 'refresh_token']) {
      const line = setCookieLine(res, name);
      expect(line).toBeDefined();
      expect(line).toMatch(/HttpOnly/);
      expect(line).toMatch(/SameSite=Lax/);
      expect(line).toMatch(/Path=\//);
    }
  });

  it('register normalises the email and login accepts any casing', async () => {
    const agent = request.agent(app.getHttpServer());
    const res = await register(agent, ' Alice@Example.COM ').expect(201);
    expect(res.body.user.email).toBe('alice@example.com');

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'ALICE@example.com', password: PASSWORD })
      .expect(200);
  });

  it('register rejects a duplicate email with 409', async () => {
    await register(request.agent(app.getHttpServer())).expect(201);

    const res = await register(request.agent(app.getHttpServer()), 'ALICE@example.com').expect(409);
    expect(res.body.message).toBe('Email already registered');
  });

  it('register rejects a short password with 400', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ email: 'alice@example.com', password: 'short' })
      .expect(400);

    expect(res.body.message).toEqual(expect.arrayContaining([expect.stringMatching(/^password/)]));
  });

  it('stores a scrypt hash, not the password', async () => {
    await register(request.agent(app.getHttpServer())).expect(201);

    const user = await prisma.user.findUniqueOrThrow({ where: { email: 'alice@example.com' } });
    expect(user.passwordHash.startsWith('scrypt$')).toBe(true);
    expect(user.passwordHash).not.toContain(PASSWORD);
  });

  it('login with a wrong password or unknown email returns the same 401 message', async () => {
    await register(request.agent(app.getHttpServer())).expect(201);
    const server = app.getHttpServer();

    const wrongPassword = await request(server)
      .post('/api/auth/login')
      .send({ email: 'alice@example.com', password: 'not the password' })
      .expect(401);
    const unknownEmail = await request(server)
      .post('/api/auth/login')
      .send({ email: 'nobody@example.com', password: PASSWORD })
      .expect(401);

    expect(wrongPassword.body.message).toBe('Invalid email or password');
    expect(unknownEmail.body.message).toBe('Invalid email or password');
    expect(setCookieLine(wrongPassword, 'access_token')).toBeUndefined();
  });

  it('me returns the user with a valid access cookie', async () => {
    const agent = request.agent(app.getHttpServer());
    await register(agent).expect(201);

    const res = await agent.get('/api/auth/me').expect(200);
    expect(res.body.user.email).toBe('alice@example.com');
  });

  it('me returns 401 without cookies', async () => {
    await request(app.getHttpServer()).get('/api/auth/me').expect(401);
  });

  it('me returns 401 for an expired access token', async () => {
    const res = await register(request.agent(app.getHttpServer())).expect(201);
    const expired = new JwtService().sign(
      { sub: res.body.user.id, exp: Math.floor(Date.now() / 1000) - 10 },
      { secret: process.env.JWT_ACCESS_SECRET },
    );

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', `access_token=${expired}`)
      .expect(401);
  });

  it('me returns 401 for a token signed with another secret', async () => {
    const res = await register(request.agent(app.getHttpServer())).expect(201);
    const forged = new JwtService().sign(
      { sub: res.body.user.id },
      { secret: 'x'.repeat(40), expiresIn: 60 },
    );

    await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Cookie', `access_token=${forged}`)
      .expect(401);
  });

  it('logout clears both cookies', async () => {
    const agent = request.agent(app.getHttpServer());
    const registered = await register(agent).expect(201);
    expect(cookieValue(registered, 'refresh_token')).toBeTruthy();

    const res = await agent.post('/api/auth/logout').expect(204);

    for (const name of ['access_token', 'refresh_token']) {
      const line = setCookieLine(res, name);
      expect(line).toMatch(new RegExp(`^${name}=;`));
      expect(line).toMatch(/Expires=Thu, 01 Jan 1970/);
    }
    await agent.get('/api/auth/me').expect(401);
  });

  it('the sixth login attempt within a minute returns 429', async () => {
    const server = app.getHttpServer();
    const attempt = () =>
      request(server).post('/api/auth/login').send({ email: 'a@b.co', password: 'nope' });

    for (let i = 0; i < 5; i++) await attempt().expect(401);
    await attempt().expect(429);
  });

  it('a spoofed X-Forwarded-For does not get around the login limit', async () => {
    const server = app.getHttpServer();
    const attempt = (i: number) =>
      request(server)
        .post('/api/auth/login')
        .set('X-Forwarded-For', `10.0.0.${i}`)
        .send({ email: 'a@b.co', password: 'nope' });

    for (let i = 0; i < 5; i++) await attempt(i).expect(401);
    await attempt(99).expect(429);
  });

  it('the login limit is per account', async () => {
    const server = app.getHttpServer();
    const attempt = (email: string) =>
      request(server).post('/api/auth/login').send({ email, password: 'nope' });

    for (let i = 0; i < 5; i++) await attempt('alice@example.com').expect(401);
    await attempt('ALICE@example.com ').expect(429); // same account after normalising
    await attempt('bob@example.com').expect(401);
  });

  it('health is still public', async () => {
    await request(app.getHttpServer()).get('/api/health').expect(200);
  });
});
