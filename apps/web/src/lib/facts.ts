import type { Fact } from '@jobhunt/shared';

/** Tags typed as comma-separated text: "Jest, Supertest" → ["Jest", "Supertest"]. */
export function parseTags(text: string): string[] {
  return text
    .split(',')
    .map((tag) => tag.trim())
    .filter((tag) => tag !== '');
}

/** Facts under their project, projects A–Z; facts keep the api's order (newest first). */
export function groupByProject(facts: Fact[]): Array<{ project: string; facts: Fact[] }> {
  const groups = new Map<string, Fact[]>();
  for (const fact of facts) groups.set(fact.project, [...(groups.get(fact.project) ?? []), fact]);
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([project, list]) => ({ project, facts: list }));
}
