import { createJobSchema, JOB_STATUSES, jobStatusSchema, updateJobSchema } from './jobs';

describe('createJobSchema', () => {
  it('fills in the defaults', () => {
    const job = createJobSchema.parse({ title: 'Dev', company: 'Acme' });
    expect(job.status).toBe('SAVED');
    expect(job.rawText).toBe('');
  });

  it('reports salaryMin above salaryMax on the salaryMax field', () => {
    const result = createJobSchema.safeParse({
      title: 'Dev',
      company: 'Acme',
      salaryMin: 50000,
      salaryMax: 30000,
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toContainEqual(['salaryMax']);
  });

  it('rejects a javascript: URL', () => {
    const result = createJobSchema.safeParse({
      title: 'Dev',
      company: 'Acme',
      sourceUrl: 'javascript:alert(1)',
    });
    expect(result.success).toBe(false);
  });

  it('accepts an https URL', () => {
    const result = createJobSchema.safeParse({
      title: 'Dev',
      company: 'Acme',
      sourceUrl: 'https://jobs.example.com/123',
    });
    expect(result.success).toBe(true);
  });

  it('rejects a title that is only spaces', () => {
    expect(createJobSchema.safeParse({ title: '   ', company: 'Acme' }).success).toBe(false);
  });
});

describe('updateJobSchema', () => {
  it('rejects an empty update', () => {
    expect(updateJobSchema.safeParse({}).success).toBe(false);
  });

  it('accepts null to clear an optional field', () => {
    expect(updateJobSchema.parse({ notes: null })).toEqual({ notes: null });
  });

  it('checks the salary range only when both values are sent', () => {
    expect(updateJobSchema.safeParse({ salaryMin: 50000 }).success).toBe(true);
    expect(updateJobSchema.safeParse({ salaryMin: 50000, salaryMax: 30000 }).success).toBe(false);
  });
});

describe('job statuses', () => {
  it('lists the five board columns in order', () => {
    expect(JOB_STATUSES).toEqual(['SAVED', 'APPLIED', 'INTERVIEW', 'OFFER', 'REJECTED']);
  });

  it('rejects an unknown status', () => {
    expect(jobStatusSchema.safeParse('GHOSTED').success).toBe(false);
  });
});
