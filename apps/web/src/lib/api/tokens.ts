import { accessTokenListSchema, createdAccessTokenSchema } from '@jobhunt/shared';
import { api } from './browser';

/** TanStack Query key for the user's personal access tokens (the Connect Claude page). */
export const TOKENS_KEY = ['tokens'];

export const listTokens = (signal?: AbortSignal) =>
  api('/api/tokens', { schema: accessTokenListSchema, signal });

/** The answer is the only time the raw token is sent: show it once, never store it. */
export const createToken = (name: string) =>
  api('/api/tokens', { method: 'POST', body: { name }, schema: createdAccessTokenSchema });

export const revokeToken = (id: string) =>
  api<void>(`/api/tokens/${encodeURIComponent(id)}`, { method: 'DELETE' });
