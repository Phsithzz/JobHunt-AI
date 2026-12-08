import {
  authResponseSchema,
  factListSchema,
  jobListSchema,
  jobSchema,
  type Fact,
  type Job,
  type JobStatus,
} from '@jobhunt/shared';
import type { z } from 'zod';
import type { Config } from './config';

export type JobHuntApiErrorKind =
  'unauthorized' | 'forbidden' | 'not-found' | 'bad-request' | 'unreachable' | 'invalid-response';

/** Why a call failed. For 400 and 403 the message is the api's own. */
export class JobHuntApiError extends Error {
  constructor(
    readonly kind: JobHuntApiErrorKind,
    message: string,
  ) {
    super(message);
  }
}

const KIND_BY_STATUS: Record<number, JobHuntApiErrorKind> = {
  400: 'bad-request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not-found',
};

/**
 * The JobHunt api, as a personal access token sees it: read jobs and facts, add notes. Every
 * call goes through the web app's origin (`/api/*` is passed on to the api), with the token as
 * a bearer header and never a cookie. Answers are checked against the shared schemas.
 */
export class JobHuntApi {
  constructor(
    private readonly config: Config,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async me(): Promise<{ email: string }> {
    const { user } = await this.request('/api/auth/me', authResponseSchema);
    return { email: user.email };
  }

  listJobs(status?: JobStatus): Promise<Job[]> {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    return this.request(`/api/jobs${query}`, jobListSchema);
  }

  getJob(id: string): Promise<Job> {
    return this.request(`/api/jobs/${encodeURIComponent(id)}`, jobSchema);
  }

  listFacts(): Promise<Fact[]> {
    return this.request('/api/facts', factListSchema);
  }

  addNote(id: string, text: string): Promise<Job> {
    return this.request(`/api/jobs/${encodeURIComponent(id)}/notes`, jobSchema, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text }),
    });
  }

  private async request<S extends z.ZodType>(
    path: string,
    schema: S,
    init: RequestInit = {},
  ): Promise<z.infer<S>> {
    let res: Response;
    try {
      res = await this.fetchImpl(this.config.apiUrl + path, {
        ...init,
        headers: {
          ...(init.headers as Record<string, string>),
          authorization: `Bearer ${this.config.token}`,
        },
      });
    } catch {
      throw new JobHuntApiError('unreachable', `JobHunt is not running at ${this.config.apiUrl}.`);
    }

    const body: unknown = await res.json().catch(() => undefined);
    if (!res.ok) {
      const kind = KIND_BY_STATUS[res.status] ?? 'invalid-response';
      throw new JobHuntApiError(kind, messageOf(body) ?? `JobHunt answered ${res.status}.`);
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      throw new JobHuntApiError(
        'invalid-response',
        'JobHunt sent an answer this server cannot read.',
      );
    }
    return parsed.data;
  }
}

/** Nest sends `message` as a string, or as a list (validation): the first one is enough. */
function messageOf(body: unknown): string | undefined {
  if (typeof body !== 'object' || body === null || !('message' in body)) return undefined;
  const { message } = body;
  if (typeof message === 'string') return message;
  if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  return undefined;
}
