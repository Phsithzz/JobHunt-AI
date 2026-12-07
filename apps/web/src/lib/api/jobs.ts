import {
  jobListSchema,
  jobSchema,
  type createJobSchema,
  type JobStatus,
  type UpdateJobInput,
} from '@jobhunt/shared';
import type { z } from 'zod';
import { api } from './browser';

/** What the form sends; defaults such as status are filled in by the api. */
export type NewJob = z.input<typeof createJobSchema>;

const jobPath = (id: string) => `/api/jobs/${encodeURIComponent(id)}`;

export const listJobs = (status?: JobStatus, signal?: AbortSignal) =>
  api(`/api/jobs${status ? `?status=${status}` : ''}`, { schema: jobListSchema, signal });

export const getJob = (id: string, signal?: AbortSignal) =>
  api(jobPath(id), { schema: jobSchema, signal });

export const createJob = (input: NewJob) =>
  api('/api/jobs', { method: 'POST', body: input, schema: jobSchema });

export const updateJob = (id: string, input: UpdateJobInput) =>
  api(jobPath(id), { method: 'PATCH', body: input, schema: jobSchema });

export const deleteJob = (id: string) => api<void>(jobPath(id), { method: 'DELETE' });

/** Queues the post for (re-)analysis. The api answers 202 at once; the result comes by polling. */
export const extractJob = (id: string) =>
  api(`${jobPath(id)}/extract`, { method: 'POST', schema: jobSchema });

/** Queues a match against the user's facts. 400 says why it cannot run yet. */
export const matchJob = (id: string) =>
  api(`${jobPath(id)}/match`, { method: 'POST', schema: jobSchema });
