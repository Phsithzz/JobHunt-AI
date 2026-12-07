import type { Fact } from '@jobhunt/shared';

const chip = 'inline-block rounded-full px-2 py-0.5 align-baseline text-xs font-medium';

/** A cited fact: its project name; opening it shows the statement and where to check it. */
export function FactChip({ fact }: { fact: Fact }) {
  return (
    <details className="relative inline-block align-baseline">
      <summary
        className={`${chip} cursor-pointer list-none bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 [&::-webkit-details-marker]:hidden`}
      >
        {fact.project}
      </summary>
      <span className="absolute left-0 z-10 mt-1 block w-72 rounded-lg border border-zinc-200 bg-white p-3 text-xs text-zinc-800 shadow-lg dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200">
        <span className="block">{fact.statement}</span>
        {fact.source && (
          <span className="mt-1 block break-all text-zinc-500">Source: {fact.source}</span>
        )}
      </span>
    </details>
  );
}

/** The AI cited a fact it was never shown: nothing backs the claim. */
export function NoEvidenceChip() {
  return (
    <span
      title="The AI cited a fact that does not exist."
      className={`${chip} bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300`}
    >
      No evidence
    </span>
  );
}

/** The cited fact was deleted after the answer or match was made. */
export function DeletedFactChip() {
  return (
    <span
      title="This fact was deleted."
      className={`${chip} bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400`}
    >
      Deleted fact
    </span>
  );
}
