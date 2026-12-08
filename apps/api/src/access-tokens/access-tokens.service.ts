import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { MAX_ACCESS_TOKENS, type AccessToken, type CreatedAccessToken } from '@jobhunt/shared';
import { bearerToken } from '../auth/bearer';
import { PrismaService } from '../prisma/prisma.service';
import { ACCESS_TOKEN_PREFIX, generateAccessToken, hashAccessToken } from './access-token.crypto';
import { toAccessTokenDto } from './access-token.mapper';

/** `lastUsedAt` is rewritten at most this often, so reading through a token is not a write each time. */
const LAST_USED_EVERY_MS = 60_000;

/** The token behind a request: who it belongs to, and its name for the notes it adds. */
export type VerifiedAccessToken = { id: string; userId: string; name: string };

/** What a request carries: no bearer header, a token that does not work, or a working one. */
export type RequestToken =
  { kind: 'none' } | { kind: 'invalid' } | { kind: 'valid'; token: VerifiedAccessToken };

type BearerRequest = { headers: Record<string, unknown> };

/**
 * Personal access tokens. Like everything else, each query is scoped to the owner, so another
 * user's token behaves exactly like a missing one. Revoking keeps the row (with `revokedAt`).
 */
@Injectable()
export class AccessTokensService {
  // Both the throttler and the auth guard ask about the same request: look the token up once.
  private readonly seen = new WeakMap<object, Promise<RequestToken>>();

  constructor(private readonly prisma: PrismaService) {}

  /** The bearer token on a request, looked up once per request however often it is asked. */
  fromRequest(req: BearerRequest): Promise<RequestToken> {
    let result = this.seen.get(req);
    if (!result) {
      const token = bearerToken(req);
      result = token
        ? this.verify(token).then((verified): RequestToken =>
            verified ? { kind: 'valid', token: verified } : { kind: 'invalid' },
          )
        : Promise.resolve({ kind: 'none' });
      this.seen.set(req, result);
    }
    return result;
  }

  async list(userId: string): Promise<AccessToken[]> {
    const rows = await this.prisma.accessToken.findMany({
      where: { userId, revokedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(toAccessTokenDto);
  }

  async create(userId: string, name: string): Promise<CreatedAccessToken> {
    const active = await this.prisma.accessToken.count({ where: { userId, revokedAt: null } });
    if (active >= MAX_ACCESS_TOKENS) {
      throw new BadRequestException([
        `You can have at most ${MAX_ACCESS_TOKENS} tokens. Revoke one first.`,
      ]);
    }
    const { token, prefix, tokenHash } = generateAccessToken();
    const row = await this.prisma.accessToken.create({
      data: { userId, name, prefix, tokenHash },
    });
    return { ...toAccessTokenDto(row), token };
  }

  async revoke(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.accessToken.updateMany({
      where: { id, userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (count === 0) throw new NotFoundException('Token not found');
  }

  /** The owner of an active token, or null. Also notes when it was last used (once a minute). */
  async verify(token: string): Promise<VerifiedAccessToken | null> {
    if (!token.startsWith(ACCESS_TOKEN_PREFIX)) return null;
    const row = await this.prisma.accessToken.findUnique({
      where: { tokenHash: hashAccessToken(token) },
      select: { id: true, userId: true, name: true, revokedAt: true },
    });
    if (!row || row.revokedAt) return null;

    const now = new Date();
    await this.prisma.accessToken.updateMany({
      where: {
        id: row.id,
        OR: [
          { lastUsedAt: null },
          { lastUsedAt: { lt: new Date(now.getTime() - LAST_USED_EVERY_MS) } },
        ],
      },
      data: { lastUsedAt: now },
    });
    return { id: row.id, userId: row.userId, name: row.name };
  }
}
