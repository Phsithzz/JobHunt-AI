import { estimateTokens } from '../llm/estimate-tokens';

/** The parts of a fact a prompt needs. */
export interface FactForPrompt {
  id: string;
  project: string;
  statement: string;
  tags: string[];
  updatedAt: Date;
}

/** A fact with the short label (F1, F2…) the model sees instead of its database id. */
export interface LabelledFact extends FactForPrompt {
  label: string;
}

/** One line of a prompt: `[F1] (Hotel Booking) Wrote 40 tests. Tags: Jest, Supertest`. */
export function factLine(fact: LabelledFact): string {
  const tags = fact.tags.length > 0 ? ` Tags: ${fact.tags.join(', ')}` : '';
  return `[${fact.label}] (${fact.project}) ${fact.statement}${tags}`;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * A skill found as a whole word, ignoring case: "Go" matches "in Go." but not "Google". Only
 * Latin letters and digits join a word, because Thai often runs straight into an English
 * skill name ("ด้วยFlutterเชื่อม").
 */
function wordPattern(skill: string): RegExp {
  return new RegExp(`(^|[^a-z0-9])${escapeRegExp(skill)}($|[^a-z0-9])`, 'i');
}

/**
 * Chooses the facts a prompt can hold and labels them F1, F2… in the order chosen. Facts the
 * caller must keep (`priorityIds`, such as ones the conversation already cited) come first,
 * then those naming more of the job's skills, then the newest. A fact too long for what is
 * left of the budget is skipped and smaller ones are still tried.
 */
export function selectFacts(
  facts: FactForPrompt[],
  skills: string[],
  budgetTokens: number,
  priorityIds: ReadonlySet<string> = new Set(),
): LabelledFact[] {
  const patterns = skills
    .map((skill) => skill.trim())
    .filter((skill) => skill !== '')
    .map(wordPattern);
  const relevance = (fact: FactForPrompt) => {
    const text = [fact.statement, ...fact.tags].join('\n');
    return patterns.filter((pattern) => pattern.test(text)).length;
  };

  const ranked = facts
    .map((fact) => ({ fact, priority: priorityIds.has(fact.id), score: relevance(fact) }))
    .sort(
      (a, b) =>
        Number(b.priority) - Number(a.priority) ||
        b.score - a.score ||
        b.fact.updatedAt.getTime() - a.fact.updatedAt.getTime(),
    );

  const chosen: LabelledFact[] = [];
  let left = budgetTokens;
  for (const { fact } of ranked) {
    const labelled = { ...fact, label: `F${chosen.length + 1}` };
    const cost = estimateTokens(factLine(labelled));
    if (cost > left) continue;
    chosen.push(labelled);
    left -= cost;
  }
  return chosen;
}
