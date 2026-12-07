import { labelCitations, resolveCitations } from './citations';

const offered = new Map([
  ['F1', 'fact-a'],
  ['F2', 'fact-b'],
]);

describe('resolveCitations', () => {
  it('resolves offered labels to ids', () => {
    expect(resolveCitations('Built it [F1]. Tested it [F2].', offered)).toBe(
      'Built it [fact:fact-a]. Tested it [fact:fact-b].',
    );
  });

  it('marks a label that was not offered as unknown', () => {
    expect(resolveCitations('Led a team [F7].', offered)).toBe('Led a team [fact:unknown].');
  });

  it('resolves a label at the very end', () => {
    expect(resolveCitations('Flutter [F2]', offered)).toBe('Flutter [fact:fact-b]');
  });

  it('splits a list of labels into one citation each', () => {
    expect(resolveCitations('Both [F1, F9] and [F2,F1].', offered)).toBe(
      'Both [fact:fact-a][fact:unknown] and [fact:fact-b][fact:fact-a].',
    );
  });

  it('leaves other brackets and bare labels alone', () => {
    const text = 'Use [Flutter] and F1 here, or [S1].';
    expect(resolveCitations(text, offered)).toBe(text);
  });
});

describe('labelCitations', () => {
  it('labels history citations and marks removed ones', () => {
    const ids = new Map([['fact-a', 'F3']]);
    expect(
      labelCitations('Built it [fact:fact-a], tested [fact:fact-gone], led [fact:unknown].', ids),
    ).toBe('Built it [F3], tested [fact], led [no evidence].');
  });
});
