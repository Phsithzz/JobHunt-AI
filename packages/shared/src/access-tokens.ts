import { z } from 'zod';

/** Longest name a token can have ("Claude Code", "Desktop at home"). */
export const MAX_TOKEN_NAME_CHARS = 60;

/** Most tokens one user can have at the same time (revoked ones do not count). */
export const MAX_ACCESS_TOKENS = 10;

/** A personal access token lets an MCP server read the user's jobs and facts and add notes. */
export const createAccessTokenSchema = z.object({
  name: z.string().trim().min(1).max(MAX_TOKEN_NAME_CHARS),
});

/** A token as listed: never the secret itself, only a prefix to tell tokens apart. */
export const accessTokenSchema = z.object({
  id: z.string(),
  name: z.string(),
  prefix: z.string(),
  createdAt: z.iso.datetime(),
  lastUsedAt: z.iso.datetime().nullable(),
});

export const accessTokenListSchema = z.array(accessTokenSchema);

/** The answer to creating a token: the only time the raw token is sent. */
export const createdAccessTokenSchema = accessTokenSchema.extend({ token: z.string() });

export type CreateAccessTokenInput = z.infer<typeof createAccessTokenSchema>;
export type AccessToken = z.infer<typeof accessTokenSchema>;
export type CreatedAccessToken = z.infer<typeof createdAccessTokenSchema>;
