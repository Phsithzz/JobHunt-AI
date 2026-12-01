import type { ExtractionStatus, Job } from '@jobhunt/shared';
import { isAnalysing, jobTitle, pollInterval } from './extraction';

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
