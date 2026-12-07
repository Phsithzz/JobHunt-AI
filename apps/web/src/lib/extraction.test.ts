import type { ExtractionStatus, Job } from '@jobhunt/shared';
import { formatExperience, formatSalary, isAnalysing, jobTitle, pollInterval } from './extraction';

const job = (extractionStatus: ExtractionStatus, title: string | null = 'Dev') =>
  ({ id: extractionStatus, title, extractionStatus }) as Job;

describe('isAnalysing', () => {
  it('is true only while queued or running', () => {
    expect(
      ['NONE', 'QUEUED', 'RUNNING', 'DONE', 'FAILED'].map((s) =>
        isAnalysing(s as ExtractionStatus),
      ),
    ).toEqual([false, true, true, false, false]);
  });
});

describe('pollInterval', () => {
  it('is 2500 while any job is queued or running', () => {
    expect(pollInterval([job('DONE'), job('RUNNING')])).toBe(2500);
    expect(pollInterval(job('QUEUED'))).toBe(2500);
  });

  it('polls while a match is queued or running', () => {
    expect(pollInterval({ ...job('DONE'), matchStatus: 'RUNNING' } as Job)).toBe(2500);
    expect(pollInterval([job('DONE'), { ...job('NONE'), matchStatus: 'QUEUED' } as Job])).toBe(
      2500,
    );
    expect(pollInterval({ ...job('DONE'), matchStatus: 'DONE' } as Job)).toBe(false);
  });

  it('is false when nothing is analysing or there is no data', () => {
    expect(pollInterval([job('DONE'), job('FAILED'), job('NONE')])).toBe(false);
    expect(pollInterval(job('DONE'))).toBe(false);
    expect(pollInterval([])).toBe(false);
    expect(pollInterval(undefined)).toBe(false);
  });
});

describe('jobTitle', () => {
  it('prefers the title, then "Analysing…", then "Untitled job"', () => {
    expect(jobTitle(job('RUNNING', 'Flutter Dev'))).toBe('Flutter Dev');
    expect(jobTitle(job('QUEUED', null))).toBe('Analysing…');
    expect(jobTitle(job('FAILED', null))).toBe('Untitled job');
    expect(jobTitle(job('NONE', null))).toBe('Untitled job');
  });
});

describe('formatExperience', () => {
  it('shows a range, a minimum, a maximum, or a dash', () => {
    expect(formatExperience(1, 3)).toBe('1–3 years');
    expect(formatExperience(2, null)).toBe('2+ years');
    expect(formatExperience(0, null)).toBe('No experience required');
    expect(formatExperience(null, 5)).toBe('Up to 5 years');
    expect(formatExperience(null, null)).toBe('—');
  });
});

describe('formatSalary', () => {
  it('shows the range with currency and period', () => {
    expect(formatSalary({ min: 25000, max: 37000, currency: 'THB', period: 'month' })).toBe(
      '25,000–37,000 THB / month',
    );
  });

  it('handles one-sided ranges and a missing salary', () => {
    expect(formatSalary({ min: 30000, max: null, currency: 'THB', period: 'month' })).toBe(
      'From 30,000 THB / month',
    );
    expect(formatSalary({ min: null, max: 4200, currency: 'USD', period: null })).toBe(
      'Up to 4,200 USD',
    );
    expect(formatSalary({ min: null, max: null, currency: null, period: null })).toBe('Not stated');
  });
});
