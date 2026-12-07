import type { ExtractionStatus, Job, JobExtraction } from '@jobhunt/shared';

/** How often to re-fetch while an analysis is in progress. */
export const ANALYSIS_POLL_MS = 2_500;

export function isAnalysing(status: ExtractionStatus): boolean {
  return status === 'QUEUED' || status === 'RUNNING';
}

/** For TanStack Query's refetchInterval: poll only while an analysis or a match is running. */
export function pollInterval(data: Job | Job[] | undefined): number | false {
  if (!data) return false;
  const jobs = Array.isArray(data) ? data : [data];
  const busy = (job: Job) => isAnalysing(job.extractionStatus) || isAnalysing(job.matchStatus);
  return jobs.some(busy) ? ANALYSIS_POLL_MS : false;
}

/** A pasted-only job has no title until the analysis fills it. */
export function jobTitle(job: Pick<Job, 'title' | 'extractionStatus'>): string {
  if (job.title) return job.title;
  return isAnalysing(job.extractionStatus) ? 'Analysing…' : 'Untitled job';
}

export function formatExperience(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return `${min}–${max} years`;
  if (min === 0) return 'No experience required';
  if (min !== null) return `${min}+ years`;
  if (max !== null) return `Up to ${max} years`;
  return '—';
}

const amount = (value: number) => value.toLocaleString('en-US');

export function formatSalary(salary: JobExtraction['salary']): string {
  const { min, max, currency, period } = salary;
  if (min === null && max === null) return 'Not stated';
  const unit = [currency, period && `/ ${period}`].filter(Boolean).join(' ');
  const range =
    min !== null && max !== null
      ? `${amount(min)}–${amount(max)}`
      : min !== null
        ? `From ${amount(min)}`
        : `Up to ${amount(max as number)}`;
  return unit ? `${range} ${unit}` : range;
}
