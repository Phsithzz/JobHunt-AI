import type { ExtractionStatus, Job } from '@jobhunt/shared';

/** How often to re-fetch while an analysis is in progress. */
export const ANALYSIS_POLL_MS = 2_500;

export function isAnalysing(status: ExtractionStatus): boolean {
  return status === 'QUEUED' || status === 'RUNNING';
}

/** For TanStack Query's refetchInterval: poll only while something is being analysed. */
export function pollInterval(data: Job | Job[] | undefined): number | false {
  if (!data) return false;
  const jobs = Array.isArray(data) ? data : [data];
  return jobs.some((job) => isAnalysing(job.extractionStatus)) ? ANALYSIS_POLL_MS : false;
}

/** A pasted-only job has no title until the analysis fills it. */
export function jobTitle(job: Pick<Job, 'title' | 'extractionStatus'>): string {
  if (job.title) return job.title;
  return isAnalysing(job.extractionStatus) ? 'Analysing…' : 'Untitled job';
}
