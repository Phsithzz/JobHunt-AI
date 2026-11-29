import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { hashRefreshToken } from '../src/auth/refresh-token.crypto';
import type { PrismaService } from '../src/prisma/prisma.service';
import { cookieValue, setCookieLine } from './support/cookies';
import { createTestApp, resetDb } from './support/test-app';

const CREDENTIALS = { email: 'alice@example.com', password: 'correct horse battery' };

describe('refresh token rotation (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeEach(async () => {
    ({ app, prisma } = await createTestApp());
    await resetDb(prisma);
  });

  afterEach(async () => {
    await app.close();
  });

  /** Registers once and returns the refresh token from that sign-in. */
  async function signUp(): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send(CREDENTIALS)
      .expect(201);
    return cookieValue(res, 'refresh_token')!;
  }

  async function logIn(): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send(CREDENTIALS)
      .expect(200);
    return cookieValue(res, 'refresh_token')!;
  }

  const refreshWith = (token: string) =>
    request(app.getHttpServer()).post('/api/auth/refresh').set('Cookie', `refresh_token=${token}`);

  const rowOf = (token: string) =>
    prisma.refreshToken.findUniqueOrThrow({ where: { tokenHash: hashRefreshToken(token) } });

  it('refresh rotates the token and sets new cookies', async () => {
    const original = await signUp();

    const res = await refreshWith(original).expect(200);

    expect(res.body.user.email).toBe(CREDENTIALS.email);
    const rotated = cookieValue(res, 'refresh_token');
    expect(rotated).toBeTruthy();
    expect(rotated).not.toBe(original);
    expect(cookieValue(res, 'access_token')).toBeTruthy();
    expect((await rowOf(original)).revokedReason).toBe('ROTATED');
    expect((await rowOf(rotated!)).familyId).toBe((await rowOf(original)).familyId);
  });

  it('refresh without a cookie returns 401', async () => {
    await request(app.getHttpServer()).post('/api/auth/refresh').expect(401);
  });

  it('refresh with an unknown token returns 401 and clears cookies', async () => {
    const res = await refreshWith('not-a-token-we-issued').expect(401);

    expect(setCookieLine(res, 'refresh_token')).toMatch(/^refresh_token=;/);
    expect(setCookieLine(res, 'access_token')).toMatch(/^access_token=;/);
  });

  it('reusing a rotated token within the grace window still succeeds', async () => {
    const original = await signUp();
    await refreshWith(original).expect(200);

    // e.g. two prefetches sent the same cookie at the same moment
    await refreshWith(original).expect(200);

    const { familyId } = await rowOf(original);
    const flagged = await prisma.refreshToken.count({
      where: { familyId, revokedReason: 'REUSE_DETECTED' },
    });
    expect(flagged).toBe(0);
  });

  it('reusing a rotated token after the grace window revokes the whole family', async () => {
    const original = await signUp();
    const newest = cookieValue(await refreshWith(original).expect(200), 'refresh_token')!;
    await prisma.refreshToken.update({
      where: { tokenHash: hashRefreshToken(original) },
      data: { revokedAt: new Date(Date.now() - 60_000) },
    });

    await refreshWith(original).expect(401);

    expect((await rowOf(newest)).revokedReason).toBe('REUSE_DETECTED');
    await refreshWith(newest).expect(401);
  });

  it('an expired refresh token returns 401', async () => {
    const original = await signUp();
    await prisma.refreshToken.update({
      where: { tokenHash: hashRefreshToken(original) },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });

    await refreshWith(original).expect(401);
  });

  it('logout on one device keeps the other device signed in', async () => {
    const deviceA = await signUp();
    const deviceB = await logIn();

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', `refresh_token=${deviceA}`)
      .expect(204);

    await refreshWith(deviceB).expect(200);
  });

  it('a rotated token cannot revive a session that was logged out', async () => {
    const original = await signUp();
    const newest = cookieValue(await refreshWith(original).expect(200), 'refresh_token')!;
    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', `refresh_token=${newest}`)
      .expect(204);

    // still inside the 30 s grace window, but the session itself has ended
    await refreshWith(original).expect(401);
  });

  it('logout revokes the refresh token', async () => {
    const original = await signUp();

    await request(app.getHttpServer())
      .post('/api/auth/logout')
      .set('Cookie', `refresh_token=${original}`)
      .expect(204);

    await refreshWith(original).expect(401);
  });
});
