import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AUTH_CONFIG, type AuthConfig } from './auth.config';
import { generateRefreshToken, hashRefreshToken } from './refresh-token.crypto';

export type AuthTokens = { accessToken: string; refreshToken: string };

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

  /** Ends the session the token belongs to (every token of its family). */
  async revokeFamily(refreshToken: string, reason: 'LOGOUT' | 'REUSE_DETECTED'): Promise<void> {
    const row = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashRefreshToken(refreshToken) },
      select: { familyId: true },
    });
    if (row) await this.revokeFamilyById(row.familyId, reason);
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
