/**
 * The chat cites facts by the short labels its prompt offered (`[F3]`). Labels only mean
 * something inside one prompt, so a saved answer stores fact ids instead, and a later prompt
 * turns those ids back into whatever labels it offers.
 */

// One label, a range or a list the model wrote together: [F3], [F1-F7] or [F1, F4].
const ITEM = String.raw`F\d+(?:\s*[-–]\s*F\d+)?`;
const LABELS = new RegExp(String.raw`\[(${ITEM}(?:\s*,\s*${ITEM})*)\]`, 'g');
const SAVED = /\[fact:([^\]\s]+)\]/g;

const UNKNOWN = '[fact:unknown]';

function resolveLabel(label: string, labels: ReadonlyMap<string, string>): string {
  const id = labels.get(label);
  return id ? `[fact:${id}]` : UNKNOWN;
}

/** A range cites the offered labels inside it; a range with none is one unknown citation. */
function resolveRange(from: number, to: number, labels: ReadonlyMap<string, string>): string {
  const cited = [...labels.entries()]
    .map(([label, id]) => ({ n: Number(label.slice(1)), id }))
    .filter(({ n }) => n >= from && n <= to)
    .sort((a, b) => a.n - b.n)
    .map(({ id }) => `[fact:${id}]`);
  return cited.length > 0 ? cited.join('') : UNKNOWN;
}

/**
 * For saving an answer: each label the prompt offered becomes `[fact:<id>]`; any other label
 * becomes `[fact:unknown]`, which the page shows as "no evidence".
 */
export function resolveCitations(text: string, labels: ReadonlyMap<string, string>): string {
  return text.replace(LABELS, (_match, list: string) =>
    list
      .split(',')
      .map((item) => {
        const range = /^F(\d+)\s*[-–]\s*F(\d+)$/.exec(item.trim());
        if (range) return resolveRange(Number(range[1]), Number(range[2]), labels);
        return resolveLabel(item.trim(), labels);
      })
      .join(''),
  );
}

/**
 * For sending a saved answer back to the model: a cited fact that is in the new prompt gets its
 * new label, one that is not gets a bare `[fact]`, and an unknown citation reads `[no evidence]`.
 */
export function labelCitations(text: string, ids: ReadonlyMap<string, string>): string {
  return text.replace(SAVED, (_match, id: string) => {
    if (id === 'unknown') return '[no evidence]';
    const label = ids.get(id);
    return label ? `[${label}]` : '[fact]';
  });
}

/** Fact ids cited in a saved text. */
export function citedFactIds(text: string): string[] {
  return [...text.matchAll(SAVED)].map((match) => match[1]).filter((id) => id !== 'unknown');
}
