/**
 * The chat cites facts by the short labels its prompt offered (`[F3]`). Labels only mean
 * something inside one prompt, so a saved answer stores fact ids instead, and a later prompt
 * turns those ids back into whatever labels it offers.
 */

// One label or a list the model wrote together: [F3] or [F1, F4].
const LABELS = /\[(F\d+(?:\s*,\s*F\d+)*)\]/g;
const SAVED = /\[fact:([^\]\s]+)\]/g;

/**
 * For saving an answer: each label the prompt offered becomes `[fact:<id>]`; any other label
 * becomes `[fact:unknown]`, which the page shows as "no evidence".
 */
export function resolveCitations(text: string, labels: ReadonlyMap<string, string>): string {
  return text.replace(LABELS, (_match, list: string) =>
    list
      .split(',')
      .map((label) => {
        const id = labels.get(label.trim());
        return id ? `[fact:${id}]` : '[fact:unknown]';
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
