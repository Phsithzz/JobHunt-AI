import { MAX_NAME_CHARS, type JobExtraction } from '@jobhunt/shared';

export interface JobNameAndSalary {
  title: string | null;
  company: string | null;
  salaryMin: number | null;
  salaryMax: number | null;
}

const MAX_SALARY = 10_000_000; // same bound as the job's own salary fields

// Blank, or too long for the job (the edit form would then refuse every save), counts as missing.
const usable = (value: string | null): string | null => {
  const trimmed = value?.trim();
  return trimmed && trimmed.length <= MAX_NAME_CHARS ? trimmed : null;
};

const salaryInRange = (value: number | null): value is number =>
  value !== null && Number.isInteger(value) && value >= 0 && value <= MAX_SALARY;

/**
 * The job fields the analysis may fill: only ones that are empty, and only with values the job
 * can hold. Salary is copied only as THB per month, because that is what the job fields mean;
 * anything else stays in the analysis.
 */
export function fillableFields(
  job: JobNameAndSalary,
  data: JobExtraction,
): Partial<JobNameAndSalary> {
  const fill: Partial<JobNameAndSalary> = {};

  const title = usable(data.title);
  if (job.title === null && title) fill.title = title;
  const company = usable(data.company);
  if (job.company === null && company) fill.company = company;

  const { min, max, currency, period } = data.salary;
  const thbPerMonth = currency === 'THB' && period === 'month';
  if (
    job.salaryMin === null &&
    job.salaryMax === null &&
    thbPerMonth &&
    salaryInRange(min) &&
    salaryInRange(max) &&
    min <= max
  ) {
    fill.salaryMin = min;
    fill.salaryMax = max;
  }
  return fill;
}
