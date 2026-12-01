import type { Job as JobRow } from '../generated/prisma/client';
import { hashPostText, toJobDto } from './job.mapper';

const POST = 'Junior Flutter developer wanted. Dart, Git, GetX. Bangkok office.';

const extraction = {
  title: 'Junior Flutter developer',
  company: null,
  seniority: 'junior',
  employmentType: 'unknown',
  yearsOfExperienceMin: null,
  yearsOfExperienceMax: null,
  salary: { min: null, max: null, currency: null, period: null },
  location: 'Bangkok',
  workMode: 'onsite',
  requiredSkills: ['Flutter', 'Dart', 'Git'],
  preferredSkills: [],
};

function row(overrides: Partial<JobRow> = {}): JobRow {
  const now = new Date('2026-12-01T10:00:00Z');
  return {
    id: 'j1',
    userId: 'u1',
    title: null,
    company: null,
    sourceUrl: null,
    rawText: POST,
    salaryMin: null,
    salaryMax: null,
    status: 'SAVED',
    appliedAt: null,
    notes: null,
    createdAt: now,
    updatedAt: now,
    extractionStatus: 'DONE',
    extraction,
    extractionError: null,
    extractedAt: now,
    extractedTextHash: hashPostText(POST),
    extractionQueuedAt: now,
    ...overrides,
  } as JobRow;
}

describe('toJobDto', () => {
  it('marks a DONE extraction stale after the post text changed', () => {
    const dto = toJobDto(row({ rawText: `${POST} Edited.` }));
    expect(dto.extractionStale).toBe(true);
    expect(dto.extraction).toEqual(extraction);
  });

  it('is not stale when the text is unchanged', () => {
    expect(toJobDto(row()).extractionStale).toBe(false);
  });

  it('returns extraction null and stale true for a stored value that no longer fits the schema', () => {
    const dto = toJobDto(row({ extraction: { title: 42 } }));
    expect(dto.extraction).toBeNull();
    expect(dto.extractionStale).toBe(true);
  });

  it('NONE and FAILED jobs are never stale', () => {
    for (const extractionStatus of ['NONE', 'FAILED'] as const) {
      const dto = toJobDto(
        row({ extractionStatus, extraction: null, extractedTextHash: null, rawText: 'changed' }),
      );
      expect(dto.extractionStale).toBe(false);
    }
  });

  it('sends dates as ISO strings and no owner id', () => {
    const dto = toJobDto(row());
    expect(dto.extractedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(dto).not.toHaveProperty('userId');
    expect(dto).not.toHaveProperty('extractedTextHash');
  });
});
