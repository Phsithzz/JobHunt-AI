import type { ExtractionStatus } from '@jobhunt/shared';

/**
 * Small status pill for background AI work (the analysis, a match). Nothing is shown before or
 * after a successful run.
 */
export function ExtractionBadge({
  status,
  error,
  runningText = 'Analysing',
  failedText = 'Analysis failed',
}: {
  status: ExtractionStatus;
  error?: string | null;
  runningText?: string;
  failedText?: string;
}) {
  if (status === 'QUEUED' || status === 'RUNNING') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-800 dark:bg-sky-950 dark:text-sky-300">
        <span
          aria-hidden
          className="size-2.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
        {status === 'QUEUED' ? 'Queued' : runningText}
      </span>
    );
  }
  if (status === 'FAILED') {
    return (
      <span
        title={error ?? undefined}
        className="inline-flex rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800 dark:bg-red-950 dark:text-red-300"
      >
        {failedText}
      </span>
    );
  }
  return null;
}
