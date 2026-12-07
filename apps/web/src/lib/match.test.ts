import type { JobMatch } from '@jobhunt/shared';
import { coverageText, rejectedText } from './match';

const match = (preferredTotal: number) =>
  ({
    required: { matched: 4, total: 6 },
    preferred: { matched: 1, total: preferredTotal },
  }) as JobMatch;

describe('coverageText', () => {
  it('coverageText with and without preferred skills', () => {
    expect(coverageText(match(2))).toBe('4 of 6 required · 1 of 2 preferred');
    expect(coverageText(match(0))).toBe('4 of 6 required');
  });
});

describe('rejectedText', () => {
  it('rejectedText for 0, 1 and 2', () => {
    expect(rejectedText(0)).toBeNull();
    expect(rejectedText(1)).toBe('The AI cited 1 fact that does not exist; it was ignored.');
    expect(rejectedText(2)).toBe('The AI cited 2 facts that do not exist; they were ignored.');
  });
});
