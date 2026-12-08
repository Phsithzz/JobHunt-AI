import type { Fact } from '@jobhunt/shared';

/**
 * The facts whose project, statement or tags contain any word of the query, ignoring case.
 * Without a query (or a blank one) every fact is returned, so Claude can read them all.
 */
export function searchFacts(facts: Fact[], query?: string): Fact[] {
  const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return facts;
  return facts.filter((fact) => {
    const text = [fact.project, fact.statement, ...fact.tags].join('\n').toLowerCase();
    return words.some((word) => text.includes(word));
  });
}
