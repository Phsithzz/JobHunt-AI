import type { Fact } from '@jobhunt/shared';

/** A piece of a saved answer: plain text or one citation. */
export type Segment =
  | { type: 'text'; text: string }
  | { type: 'fact'; fact: Fact }
  | { type: 'unknown' }
  | { type: 'deleted' };

const CITATION = /\[fact:([^\]\s]+)\]/g;

/**
 * Splits a saved answer at its citations. The api stored each one as `[fact:<id>]`, or
 * `[fact:unknown]` when the AI cited a fact it was not shown. An id the user no longer has is a
 * deleted fact. A live answer's `[F3]` labels are not citations yet and stay as text.
 */
export function splitCitations(content: string, facts: ReadonlyMap<string, Fact>): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of content.matchAll(CITATION)) {
    if (match.index > last) segments.push({ type: 'text', text: content.slice(last, match.index) });
    const id = match[1];
    const fact = facts.get(id);
    if (id === 'unknown') segments.push({ type: 'unknown' });
    else if (fact) segments.push({ type: 'fact', fact });
    else segments.push({ type: 'deleted' });
    last = match.index + match[0].length;
  }
  if (last < content.length) segments.push({ type: 'text', text: content.slice(last) });
  return segments;
}
