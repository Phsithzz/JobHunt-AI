import type { Fact } from '@jobhunt/shared';
import { splitCitations } from './citations';

const fact = { id: 'fact-a', project: 'Hotel Booking' } as Fact;
const facts = new Map([[fact.id, fact]]);

describe('splitCitations', () => {
  it('splits text and known citations', () => {
    expect(splitCitations('Built it [fact:fact-a]. Then [fact:fact-a]', facts)).toEqual([
      { type: 'text', text: 'Built it ' },
      { type: 'fact', fact },
      { type: 'text', text: '. Then ' },
      { type: 'fact', fact },
    ]);
  });

  it('an id the user no longer has is a deleted citation', () => {
    expect(splitCitations('[fact:gone] shows it', facts)).toEqual([
      { type: 'deleted' },
      { type: 'text', text: ' shows it' },
    ]);
  });

  it('unknown and live labels', () => {
    expect(splitCitations('Led a team [fact:unknown] and [F3]', facts)).toEqual([
      { type: 'text', text: 'Led a team ' },
      { type: 'unknown' },
      { type: 'text', text: ' and [F3]' },
    ]);
    expect(splitCitations('', facts)).toEqual([]);
  });
});
