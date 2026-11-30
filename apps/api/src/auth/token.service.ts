import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import type { RefreshToken } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import { generateRefreshToken, hashRefreshToken } from './refresh-token.crypto';

export type AuthTokens = { accessToken: string; refreshToken: string };
export type RotateResult = { ok: true; userId: string; tokens: AuthTokens } | { ok: false };

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class TokenService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    @Inject(AUTH_CONFIG) private readonly config: AuthConfig,
  ) {}

  /** A new access token plus a refresh token. Without a familyId this starts a new session. */
  async issueForUser(userId: string, familyId: string = randomUUID()): Promise<AuthTokens> {
    const refreshToken = generateRefreshToken();
    await this.prisma.refreshToken.create({
      data: {
        userId,
        familyId,
        tokenHash: hashRefreshToken(refreshToken),
        expiresAt: new Date(Date.now() + this.config.refreshTtlDays * DAY_MS),
      },
    });
    const accessToken = await this.jwt.signAsync(
      { sub: userId },
      { secret: this.config.accessSecret, expiresIn: this.config.accessTtlSeconds },
    );
    return { accessToken, refreshToken };
  }

  async verifyAccess(token: string): Promise<{ userId: string } | null> {
    try {
      const payload = await this.jwt.verifyAsync<{ sub?: unknown }>(token, {
        secret: this.config.accessSecret,
        algorithms: ['HS256'],
      });
      return typeof payload.sub === 'string' ? { userId: payload.sub } : null;
    } catch {
      return null; // expired, wrong signature or not a JWT
    }
  }

  /**
   * Swaps a refresh token for a new one in the same family. A token that comes back after it was
   * rotated means it was copied, so the whole family is revoked, unless it comes back within the
   * grace window (two tabs or prefetches refreshing at the same moment).
   */
  async rotate(refreshToken: string): Promise<RotateResult> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(refreshToken) },
    });
    if (!row || row.expiresAt <= new Date()) return { ok: false };
    if (row.revokedAt) return this.handleRevoked(row);

    // Conditional update: only one of several concurrent requests can claim the token.
    const claimed = await this.prisma.refreshToken.updateMany({
      where: { id: row.id, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: 'ROTATED' },
    });
    if (claimed.count === 1) return this.continueFamily(row);

    const latest = await this.prisma.refreshToken.findUniqueOrThrow({ where: { id: row.id } });
    return this.handleRevoked(latest);
  }

  /** Ends the session the token belongs to (every token of its family). */
  async revokeFamily(refreshToken: string, reason: 'LOGOUT' | 'REUSE_DETECTED'): Promise<void> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(refreshToken) },
      select: { familyId: true },
    });
    if (row) await this.revokeFamilyById(row.familyId, reason);
  }

  private async handleRevoked(row: RefreshToken): Promise<RotateResult> {
    const rotatedRecently =
      row.revokedReason === 'ROTATED' &&
      row.revokedAt !== null &&
      Date.now() - row.revokedAt.getTime() <= this.config.reuseGraceSeconds * 1000;
    // The grace window only covers a session that is still alive: after logout or a detected
    // reuse no token in the family is active, and an old token must not bring it back.
    if (rotatedRecently && (await this.familyIsActive(row.familyId))) {
      return this.continueFamily(row);
    }
    await this.revokeFamilyById(row.familyId, 'REUSE_DETECTED');
    return { ok: false };
  }

  private async continueFamily(row: RefreshToken): Promise<RotateResult> {
    const tokens = await this.issueForUser(row.userId, row.familyId);
    return { ok: true, userId: row.userId, tokens };
  }

  private async familyIsActive(familyId: string): Promise<boolean> {
    const active = await this.prisma.refreshToken.count({
      where: { familyId, revokedAt: null, expiresAt: { gt: new Date() } },
    });
    return active > 0;
  }

  private async revokeFamilyById(
    familyId: string,
    reason: 'LOGOUT' | 'REUSE_DETECTED',
  ): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { familyId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }
}
