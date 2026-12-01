import { createHash } from 'node:crypto';
import { jobExtractionSchema, type Job } from '@jobhunt/shared';
import type { Job as JobRow } from '../generated/prisma/client';

/** Fingerprint of the post text an analysis was made from, to tell when it went out of date. */
export function hashPostText(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** The api's view of a job: ISO dates, no owner id, no internal hash. */
export function toJobDto(job: JobRow): Job {
  // A stored analysis that no longer fits the schema (it changed in a later milestone) is
  // treated as stale instead of being sent in an unexpected shape.
  const stored = job.extraction === null ? null : jobExtractionSchema.safeParse(job.extraction);
  const extraction = stored?.success ? stored.data : null;
  const done = job.extractionStatus === 'DONE';
  const extractionStale =
    done && (extraction === null || job.extractedTextHash !== hashPostText(job.rawText));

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
    extractionStatus: job.extractionStatus,
    extraction,
    extractionError: job.extractionError,
    extractedAt: job.extractedAt?.toISOString() ?? null,
    extractionStale,
  };
}
