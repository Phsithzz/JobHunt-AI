import { jobMatchSchema, matchOutputSchema } from './match';

describe('matchOutputSchema', () => {
  it('output: accepts S/F labels and rejects other ids', () => {
    const good = { verdicts: [{ skill: 'S1', facts: ['F2', 'F10'], reason: 'Built it.' }] };
    expect(matchOutputSchema.parse(good)).toEqual(good);
    expect(
      matchOutputSchema.safeParse({ verdicts: [{ skill: 'Flutter', facts: [], reason: '' }] })
        .success,
    ).toBe(false);
    expect(
      matchOutputSchema.safeParse({ verdicts: [{ skill: 'S1', facts: ['cmx123'], reason: '' }] })
        .success,
    ).toBe(false);
  });
});

describe('jobMatchSchema', () => {
  const match = {
    score: 63,
    required: { matched: 2, total: 3 },
    preferred: { matched: 1, total: 2 },
    skills: [{ skill: 'Flutter', kind: 'required', factIds: ['f1'], reason: 'Built an app.' }],
    recommendedProjects: [{ project: 'Hotel Booking', skills: 2 }],
    rejectedCitations: 0,
  };

  it('match: score must be 0–100', () => {
    expect(jobMatchSchema.parse(match)).toEqual(match);
    expect(jobMatchSchema.safeParse({ ...match, score: 101 }).success).toBe(false);
    expect(jobMatchSchema.safeParse({ ...match, score: -1 }).success).toBe(false);
  });
});
