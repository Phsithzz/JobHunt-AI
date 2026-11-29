import type { Job } from '@jobhunt/shared';
import type { Job as JobRow } from '../generated/prisma/client';

/** The api's view of a job: ISO dates and no owner id. */
export function toJobDto(job: JobRow): Job {
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    sourceUrl: job.sourceUrl,
    rawText: job.rawText,
    salaryMin: job.salaryMin,
    salaryMax: job.salaryMax,
    status: job.status,
    appliedAt: job.appliedAt?.toISOString() ?? null,
    notes: job.notes,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
  };
}
