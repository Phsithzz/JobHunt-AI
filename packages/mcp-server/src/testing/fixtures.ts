import type { Fact, Job } from '@jobhunt/shared';

const ISO = '2026-12-07T10:00:00.000Z';

/** An invented job: tests never hold a real post. */
export function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    id: 'job1',
    title: 'Flutter developer',
    company: 'Invented Co',
    sourceUrl: null,
    rawText: '',
    salaryMin: null,
    salaryMax: null,
    status: 'SAVED',
    appliedAt: null,
    interviewAt: null,
    notes: null,
    createdAt: ISO,
    updatedAt: ISO,
    extractionStatus: 'NONE',
    extraction: null,
    extractionError: null,
    extractedAt: null,
    extractionStale: false,
    matchStatus: 'NONE',
    match: null,
    matchError: null,
    matchedAt: null,
    matchStale: false,
    ...overrides,
  };
}

/** An invented fact: tests never hold the owner's real projects. */
export function makeFact(overrides: Partial<Fact> = {}): Fact {
  return {
    id: 'fact1',
    project: 'Hotel Booking',
    statement: 'Built the booking screens in Flutter.',
    source: null,
    tags: ['Flutter'],
    createdAt: ISO,
    updatedAt: ISO,
    ...overrides,
  };
}
