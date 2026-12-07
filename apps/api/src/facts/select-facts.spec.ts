import { estimateTokens } from '../llm/estimate-tokens';
import { factLine, selectFacts, type FactForPrompt } from './select-facts';

let seq = 0;
function fact(overrides: Partial<FactForPrompt> = {}): FactForPrompt {
  seq += 1;
  return {
    id: `fact-${seq}`,
    project: 'Hotel Booking',
    statement: `Did thing number ${seq}.`,
    tags: [],
    updatedAt: new Date(Date.UTC(2026, 10, 1) + seq * 60_000),
    ...overrides,
  };
}

const total = (facts: ReturnType<typeof selectFacts>) =>
  facts.reduce((sum, item) => sum + estimateTokens(factLine(item)), 0);

describe('selectFacts', () => {
  it('orders by relevance to the skills, then newest', () => {
    const old = fact({ statement: 'Wrote Jest tests.', updatedAt: new Date('2026-01-01') });
    const both = fact({ statement: 'Built a Flutter app.', tags: ['jest'] });
    const none = fact({ statement: 'Wrote a blog post.' });
    const recent = fact({ statement: 'Set up Jest in CI.', updatedAt: new Date('2026-11-30') });

    const picked = selectFacts([old, none, recent, both], ['Flutter', 'Jest'], 10_000);

    expect(picked.map((item) => item.id)).toEqual([both.id, recent.id, old.id, none.id]);
    expect(picked.map((item) => item.label)).toEqual(['F1', 'F2', 'F3', 'F4']);
  });

  it('matches a skill as a whole word, not inside another word', () => {
    const go = fact({ statement: 'Wrote the worker in Go.' });
    const google = fact({ statement: 'Signed in with Google.', updatedAt: new Date('2027-01-01') });

    const picked = selectFacts([google, go], ['Go'], 10_000);

    expect(picked.map((item) => item.id)).toEqual([go.id, google.id]);
  });

  it('finds a skill written against Thai text without a space', () => {
    const thai = fact({
      statement: 'ทำแอปด้วยFlutterเชื่อมกับ API',
      updatedAt: new Date('2026-01-01'),
    });
    const other = fact({ statement: 'เขียนเอกสาร', updatedAt: new Date('2027-01-01') });

    const picked = selectFacts([other, thai], ['flutter'], 10_000);

    expect(picked.map((item) => item.id)).toEqual([thai.id, other.id]);
  });

  it('facts with no relevance still fill leftover room', () => {
    const relevant = fact({ statement: 'Built a Flutter app.' });
    const other = fact({ statement: 'Wrote docs.' });

    const picked = selectFacts([other, relevant], ['Flutter'], 10_000);

    expect(picked.map((item) => item.id)).toEqual([relevant.id, other.id]);
  });

  it('200 facts stay within the budget, most relevant first', () => {
    const filler = Array.from({ length: 196 }, () =>
      fact({ statement: 'Attended a team meeting about planning.' }),
    );
    const relevant = [
      fact({ statement: 'Built a Flutter app.' }),
      fact({ statement: 'Wrote Jest tests.', tags: ['Flutter'] }),
      fact({ statement: 'Used Dart isolates.' }),
      fact({ statement: 'Something else.', tags: ['Dart', 'Flutter'] }),
    ];
    const budget = 300;

    const picked = selectFacts([...filler, ...relevant], ['Flutter', 'Dart'], budget);

    expect(total(picked)).toBeLessThanOrEqual(budget);
    expect(picked.length).toBeGreaterThan(4);
    expect(picked.length).toBeLessThan(200);
    expect(picked.slice(0, 4).map((item) => item.id)).toEqual(
      expect.arrayContaining(relevant.map((item) => item.id)),
    );
    expect(picked[0].id).toBe(relevant[3].id); // two skills
  });

  it('skips a fact too big for what is left and keeps trying smaller ones', () => {
    const big = fact({ statement: `Flutter ${'x'.repeat(400)}` });
    const small = fact({ statement: 'Flutter.' });

    const picked = selectFacts([big, small], ['Flutter'], 60);

    expect(picked.map((item) => item.id)).toEqual([small.id]);
    expect(picked[0].label).toBe('F1');
  });

  it('priority facts come first', () => {
    const relevant = fact({ statement: 'Built a Flutter app.' });
    const cited = fact({ statement: 'Wrote docs.' });

    const picked = selectFacts([relevant, cited], ['Flutter'], 10_000, new Set([cited.id]));

    expect(picked.map((item) => item.id)).toEqual([cited.id, relevant.id]);
  });
});

describe('factLine', () => {
  it('factLine formats project, statement and tags', () => {
    const base = fact({ statement: 'Wrote 40 tests.', tags: ['Jest', 'Supertest'] });
    expect(factLine({ ...base, label: 'F1' })).toBe(
      '[F1] (Hotel Booking) Wrote 40 tests. Tags: Jest, Supertest',
    );
    expect(factLine({ ...base, tags: [], label: 'F2' })).toBe(
      '[F2] (Hotel Booking) Wrote 40 tests.',
    );
  });
});
