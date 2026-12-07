import type { JobExtraction, MatchOutput } from '@jobhunt/shared';
import type { LabelledFact } from '../facts/select-facts';
import { checkMatch, labelSkills, type MatchSkill } from './check-match';

const skills: MatchSkill[] = [
  { label: 'S1', skill: 'Flutter', kind: 'required' },
  { label: 'S2', skill: 'Dart', kind: 'required' },
  { label: 'S3', skill: 'Git', kind: 'required' },
  { label: 'S4', skill: 'Docker', kind: 'preferred' },
  { label: 'S5', skill: 'Jest', kind: 'preferred' },
];

const at = new Date('2026-12-01T10:00:00Z');
const facts: LabelledFact[] = [
  { label: 'F1', id: 'fact-a', project: 'Hotel Booking', statement: 'a', tags: [], updatedAt: at },
  { label: 'F2', id: 'fact-b', project: 'Chat App', statement: 'b', tags: [], updatedAt: at },
  { label: 'F3', id: 'fact-c', project: 'Hotel Booking', statement: 'c', tags: [], updatedAt: at },
];

const check = (verdicts: MatchOutput['verdicts']) =>
  checkMatch({ skills, facts, output: { verdicts } });
const row = (match: ReturnType<typeof check>, skill: string) =>
  match.skills.find((item) => item.skill === skill);

describe('checkMatch', () => {
  it('a label not offered is dropped and counted', () => {
    const match = check([
      { skill: 'S1', facts: ['F1', 'F9', 'F9'], reason: 'Built the app in Flutter.' },
      { skill: 'S2', facts: ['F2', 'F7'], reason: 'Dart.' },
    ]);

    expect(row(match, 'Flutter')?.factIds).toEqual(['fact-a']);
    expect(row(match, 'Dart')?.factIds).toEqual(['fact-b']);
    expect(match.rejectedCitations).toBe(2);
  });

  it('a skill whose only citation was fake has no evidence', () => {
    const match = check([{ skill: 'S1', facts: ['F42'], reason: 'F42 shows Flutter.' }]);

    expect(row(match, 'Flutter')).toEqual({
      skill: 'Flutter',
      kind: 'required',
      factIds: [],
      reason: null, // the reason described evidence that does not exist
    });
    expect(match.required.matched).toBe(0);
    expect(match.score).toBe(0);
    expect(match.rejectedCitations).toBe(1);
  });

  it('a verdict for an unknown skill label is ignored', () => {
    const match = check([{ skill: 'S99', facts: ['F1', 'F8'], reason: 'Kubernetes.' }]);

    expect(match.skills.map((item) => item.skill)).toEqual([
      'Flutter',
      'Dart',
      'Git',
      'Docker',
      'Jest',
    ]);
    expect(match.skills.every((item) => item.factIds.length === 0)).toBe(true);
    expect(match.rejectedCitations).toBe(0);
  });

  it('a skill without a verdict has no evidence', () => {
    const match = check([{ skill: 'S1', facts: ['F1'], reason: 'Flutter app.' }]);

    expect(row(match, 'Git')).toEqual({
      skill: 'Git',
      kind: 'required',
      factIds: [],
      reason: null,
    });
    expect(row(match, 'Flutter')?.reason).toBe('Flutter app.');
  });

  it('verdicts for the same skill merge', () => {
    const match = check([
      { skill: 'S1', facts: ['F1'], reason: '  ' },
      { skill: 'S1', facts: ['F2', 'F1'], reason: 'Second reason.' },
      { skill: 'S1', facts: [], reason: 'Third reason.' },
    ]);

    expect(row(match, 'Flutter')).toMatchObject({
      factIds: ['fact-a', 'fact-b'],
      reason: 'Second reason.',
    });
  });

  it('a reason names the project instead of the label', () => {
    const match = check([
      { skill: 'S1', facts: ['F1'], reason: 'Fact F1 shows Flutter. F2 too, unlike F9.' },
    ]);

    expect(row(match, 'Flutter')?.reason).toBe(
      'The Hotel Booking fact shows Flutter. The Chat App fact too, unlike an unknown fact.',
    );
  });

  it('cuts a long reason to 300 characters', () => {
    const match = check([{ skill: 'S1', facts: ['F1'], reason: 'x'.repeat(400) }]);
    expect(row(match, 'Flutter')?.reason).toHaveLength(300);
  });

  it('score counts required skills double', () => {
    const match = check([
      { skill: 'S1', facts: ['F1'], reason: 'r' },
      { skill: 'S2', facts: ['F2'], reason: 'r' },
      { skill: 'S4', facts: ['F3'], reason: 'r' },
    ]);

    expect(match.required).toEqual({ matched: 2, total: 3 });
    expect(match.preferred).toEqual({ matched: 1, total: 2 });
    expect(match.score).toBe(63); // round(100 × (2×2 + 1) / (2×3 + 2))
  });

  it('recommends the top 3 projects by matched skills', () => {
    const many: LabelledFact[] = [
      ...facts,
      { label: 'F4', id: 'fact-d', project: 'Blog', statement: 'd', tags: [], updatedAt: at },
      { label: 'F5', id: 'fact-e', project: 'Arcade', statement: 'e', tags: [], updatedAt: at },
    ];
    const match = checkMatch({
      skills,
      facts: many,
      output: {
        verdicts: [
          { skill: 'S1', facts: ['F1', 'F3', 'F2'], reason: 'r' }, // Hotel Booking counts once
          { skill: 'S2', facts: ['F1', 'F4'], reason: 'r' },
          { skill: 'S3', facts: ['F5', 'F4'], reason: 'r' },
          { skill: 'S5', facts: ['F1'], reason: 'r' },
        ],
      },
    });

    expect(match.recommendedProjects).toEqual([
      { project: 'Hotel Booking', skills: 3 },
      { project: 'Blog', skills: 2 }, // ties go by name
      { project: 'Arcade', skills: 1 },
    ]);
  });

  it('a job with no skills scores 0', () => {
    const match = checkMatch({ skills: [], facts, output: { verdicts: [] } });
    expect(match.score).toBe(0);
  });
});

describe('labelSkills', () => {
  it('labelSkills: required first, duplicates and required-in-preferred dropped', () => {
    const extraction = {
      requiredSkills: [' Flutter', 'Dart', 'flutter', ''],
      preferredSkills: ['Docker', 'dart', 'docker '],
    } as JobExtraction;

    expect(labelSkills(extraction)).toEqual([
      { label: 'S1', skill: 'Flutter', kind: 'required' },
      { label: 'S2', skill: 'Dart', kind: 'required' },
      { label: 'S3', skill: 'Docker', kind: 'preferred' },
    ]);
  });
});
