import {
  factListSchema,
  factSchema,
  type CreateFactInput,
  type UpdateFactInput,
} from '@jobhunt/shared';
import { api } from './browser';

/** TanStack Query key for the user's facts (the facts page, match chips and chat chips). */
export const FACTS_KEY = ['facts'];

const factPath = (id: string) => `/api/facts/${encodeURIComponent(id)}`;

export const listFacts = (signal?: AbortSignal) =>
  api('/api/facts', { schema: factListSchema, signal });

export const createFact = (input: CreateFactInput) =>
  api('/api/facts', { method: 'POST', body: input, schema: factSchema });

export const updateFact = (id: string, input: UpdateFactInput) =>
  api(factPath(id), { method: 'PATCH', body: input, schema: factSchema });

export const deleteFact = (id: string) => api<void>(factPath(id), { method: 'DELETE' });
