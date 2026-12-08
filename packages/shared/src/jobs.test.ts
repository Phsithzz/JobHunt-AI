import {
  addJobNoteSchema,
  createJobSchema,
  JOB_STATUSES,
  jobSchema,
  jobStatusSchema,
  MAX_NOTE_CHARS,
  MAX_NOTES_CHARS,
  MIN_POST_CHARS,
  updateJobSchema,
} from './jobs';

describe('paste-only jobs', () => {
  const post = 'Junior Flutter developer wanted. Dart, Git, GetX. Bangkok office.'; // 65 chars

  it('createJobSchema accepts a pasted post without title or company', () => {
    expect(post.length).toBeGreaterThanOrEqual(MIN_POST_CHARS);
    const job = createJobSchema.parse({ rawText: post });
    expect(job.title).toBeUndefined();
    expect(job.company).toBeUndefined();
  });

  it('createJobSchema rejects neither post nor title/company', () => {
    const result = createJobSchema.safeParse({ title: 'Dev' });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toContainEqual(
      expect.objectContaining({
        path: ['rawText'],
        message: 'Paste the job post, or fill in the title and company',
      }),
    );
  });

  it('createJobSchema rejects a 49-character post with no title', () => {
    expect(createJobSchema.safeParse({ rawText: 'x'.repeat(49) }).success).toBe(false);
  });

  it('createJobSchema still accepts title and company without a post', () => {
    expect(createJobSchema.safeParse({ title: 'Dev', company: 'Acme' }).success).toBe(true);
  });

  it('updateJobSchema accepts title: null', () => {
    expect(updateJobSchema.parse({ title: null })).toEqual({ title: null });
  });

  it('updateJobSchema accepts an interview time and null', () => {
    const at = '2026-12-09T03:00:00.000Z';
    expect(updateJobSchema.parse({ interviewAt: at })).toEqual({ interviewAt: at });
    expect(updateJobSchema.parse({ interviewAt: '2026-12-09T10:00:00+07:00' }).interviewAt).toBe(
      '2026-12-09T10:00:00+07:00',
    );
    expect(updateJobSchema.parse({ interviewAt: null })).toEqual({ interviewAt: null });
    expect(updateJobSchema.safeParse({ interviewAt: 'tomorrow' }).success).toBe(false);
  });

  it('jobSchema accepts a job with a null title and a DONE extraction', () => {
    const now = new Date().toISOString();
    const job = {
      id: 'j1',
      title: null,
      company: null,
      sourceUrl: null,
      rawText: post,
      salaryMin: null,
      salaryMax: null,
      status: 'SAVED',
      appliedAt: null,
      interviewAt: null,
      notes: null,
      createdAt: now,
      updatedAt: now,
      extractionStatus: 'DONE',
      extraction: {
        title: 'Junior Flutter developer',
        company: null,
        seniority: 'junior',
        employmentType: 'unknown',
        yearsOfExperienceMin: null,
        yearsOfExperienceMax: null,
        salary: { min: null, max: null, currency: null, period: null },
        location: 'Bangkok',
        workMode: 'onsite',
        requiredSkills: ['Flutter', 'Dart'],
        preferredSkills: [],
      },
      extractionError: null,
      extractedAt: now,
      extractionStale: false,
      matchStatus: 'NONE',
      match: null,
      matchError: null,
      matchedAt: null,
      matchStale: false,
    };
    expect(jobSchema.parse(job)).toEqual(job);
  });
});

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

describe('job notes', () => {
  it('a note is trimmed and must be 1–1,000 characters', () => {
    expect(addJobNoteSchema.parse({ text: ' Call back Friday ' })).toEqual({
      text: 'Call back Friday',
    });
    expect(addJobNoteSchema.safeParse({ text: '' }).success).toBe(false);
    expect(addJobNoteSchema.safeParse({ text: 'x'.repeat(1_001) }).success).toBe(false);
    expect(MAX_NOTE_CHARS).toBe(1_000);
    expect(MAX_NOTES_CHARS).toBe(5_000);
  });
});
