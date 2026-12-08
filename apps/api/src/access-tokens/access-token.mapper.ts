import type { AccessToken } from '@jobhunt/shared';
import type { AccessToken as AccessTokenRow } from '../generated/prisma/client';

/** The api's view of a token: never its hash, never the owner id. */
export function toAccessTokenDto(row: AccessTokenRow): AccessToken {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}
