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
    interviewAt: null,
    remindedDayAt: null,
    remindedHourAt: null,
    notes: null,
    createdAt: now,
    updatedAt: now,
    extractionStatus: 'DONE',
    extraction,
    extractionError: null,
    extractedAt: now,
    extractedTextHash: hashPostText(POST),
    extractionQueuedAt: now,
    matchStatus: 'NONE',
    matchQueuedAt: null,
    matchError: null,
    match: null,
    matchedAt: null,
    ...overrides,
  } as JobRow;
}

describe('toJobDto', () => {
  it('marks a DONE extraction stale after the post text changed', () => {
    const dto = toJobDto(row({ rawText: `${POST} Edited.` }), null);
    expect(dto.extractionStale).toBe(true);
    expect(dto.extraction).toEqual(extraction);
  });

  it('is not stale when the text is unchanged', () => {
    expect(toJobDto(row(), null).extractionStale).toBe(false);
  });

  it('returns extraction null and stale true for a stored value that no longer fits the schema', () => {
    const dto = toJobDto(row({ extraction: { title: 42 } }), null);
    expect(dto.extraction).toBeNull();
    expect(dto.extractionStale).toBe(true);
  });

  it('NONE and FAILED jobs are never stale', () => {
    for (const extractionStatus of ['NONE', 'FAILED'] as const) {
      const dto = toJobDto(
        row({ extractionStatus, extraction: null, extractedTextHash: null, rawText: 'changed' }),
        null,
      );
      expect(dto.extractionStale).toBe(false);
    }
  });

  it('sends dates as ISO strings and no owner id', () => {
    const dto = toJobDto(row(), null);
    expect(dto.extractedAt).toBe('2026-12-01T10:00:00.000Z');
    expect(dto).not.toHaveProperty('userId');
    expect(dto).not.toHaveProperty('extractedTextHash');
  });
});

describe('toJobDto interview', () => {
  it('interviewAt is sent as ISO, and the reminder marks are not sent', () => {
    const dto = toJobDto(
      row({
        interviewAt: new Date('2026-12-09T03:00:00Z'),
        remindedDayAt: new Date('2026-12-08T03:00:00Z'),
      }),
      null,
    );
    expect(dto.interviewAt).toBe('2026-12-09T03:00:00.000Z');
    expect(dto).not.toHaveProperty('remindedDayAt');
    expect(dto).not.toHaveProperty('remindedHourAt');
  });

  it('interviewAt is null when not set', () => {
    expect(toJobDto(row(), null).interviewAt).toBeNull();
  });
});

describe('toJobDto match', () => {
  const match = {
    score: 67,
    required: { matched: 2, total: 3 },
    preferred: { matched: 0, total: 0 },
    skills: [{ skill: 'Flutter', kind: 'required', factIds: ['f1'], reason: 'Built an app.' }],
    recommendedProjects: [{ project: 'Hotel Booking', skills: 2 }],
    rejectedCitations: 0,
  };
  const analysedAt = new Date('2026-12-01T10:00:00Z');
  const matchedAt = new Date('2026-12-02T10:00:00Z');
  const matched = (overrides: Partial<JobRow> = {}) =>
    row({ extractedAt: analysedAt, matchStatus: 'DONE', match, matchedAt, ...overrides });

  it('a match is stale after the facts changed', () => {
    const dto = toJobDto(matched(), new Date('2026-12-03T10:00:00Z'));
    expect(dto.match).toEqual(match);
    expect(dto.matchedAt).toBe('2026-12-02T10:00:00.000Z');
    expect(dto.matchStale).toBe(true);
  });

  it('a match is stale after a newer analysis', () => {
    const dto = toJobDto(matched({ extractedAt: new Date('2026-12-03T10:00:00Z') }), null);
    expect(dto.matchStale).toBe(true);
  });

  it('a match is fresh when nothing changed since, and when facts never changed', () => {
    expect(toJobDto(matched(), new Date('2026-12-01T12:00:00Z')).matchStale).toBe(false);
    expect(toJobDto(matched(), null).matchStale).toBe(false);
    expect(toJobDto(row(), new Date()).matchStale).toBe(false); // never matched
  });

  it('a stored match that no longer fits the schema is sent as null and stale', () => {
    const dto = toJobDto(matched({ match: { score: 'high' } }), null);
    expect(dto.match).toBeNull();
    expect(dto.matchStale).toBe(true);
  });
});
