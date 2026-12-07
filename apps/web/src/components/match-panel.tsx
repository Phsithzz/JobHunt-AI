'use client';

import type { Fact, Job, JobMatch } from '@jobhunt/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { ApiError } from '@/lib/api/core';
import { FACTS_KEY, listFacts } from '@/lib/api/facts';
import { matchJob } from '@/lib/api/jobs';
import { isAnalysing } from '@/lib/extraction';
import { coverageText, rejectedText } from '@/lib/match';
import { ApiErrorBox } from './api-error-box';
import { ExtractionBadge } from './extraction-badge';
import { JOBS_KEY } from './job-board';

const NO_FACTS = 'Add some facts about your projects first.';

function FactChips({ ids, facts }: { ids: string[]; facts: ReadonlyMap<string, Fact> }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {ids.map((id) => {
        const fact = facts.get(id);
        return (
          <li
            key={id}
            title={fact?.statement ?? 'This fact was deleted.'}
            className={
              fact
                ? 'rounded-full bg-emerald-50 px-2.5 py-0.5 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                : 'rounded-full bg-zinc-100 px-2.5 py-0.5 text-sm text-zinc-500 dark:bg-zinc-800'
            }
          >
            {fact ? fact.project : 'Deleted fact'}
          </li>
        );
      })}
    </ul>
  );
}

function SkillRow({
  item,
  facts,
}: {
  item: JobMatch['skills'][number];
  facts: ReadonlyMap<string, Fact>;
}) {
  const matched = item.factIds.length > 0;
  return (
    <li className="flex flex-col gap-1 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <span
          aria-label={matched ? 'Has evidence' : 'No evidence'}
          className={matched ? 'text-emerald-600' : 'text-red-600'}
        >
          {matched ? '✓' : '✗'}
        </span>
        <span className="font-medium">{item.skill}</span>
        <span className="text-xs text-zinc-500">{item.kind}</span>
        {matched ? (
          <FactChips ids={item.factIds} facts={facts} />
        ) : (
          <span className="text-sm text-red-600">No evidence</span>
        )}
      </div>
      {item.reason && <p className="text-sm text-zinc-600 dark:text-zinc-400">{item.reason}</p>}
    </li>
  );
}

function MatchResult({ job, match }: { job: Job; match: JobMatch }) {
  const facts = useQuery({ queryKey: FACTS_KEY, queryFn: ({ signal }) => listFacts(signal) });
  const byId = new Map((facts.data ?? []).map((fact) => [fact.id, fact]));
  const rejected = rejectedText(match.rejectedCitations);

  return (
    <div className="flex flex-col gap-3">
      {job.matchStale && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          Your facts or the post analysis changed since this match.
        </p>
      )}
      <div className="flex items-baseline gap-3">
        <span className="text-3xl font-semibold">{match.score}</span>
        <span className="text-sm text-zinc-600 dark:text-zinc-400">{coverageText(match)}</span>
      </div>
      <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {match.skills.map((item) => (
          <SkillRow key={`${item.kind}:${item.skill}`} item={item} facts={byId} />
        ))}
      </ul>
      {match.recommendedProjects.length > 0 && (
        <p className="text-sm">
          <span className="font-medium">Lead with: </span>
          {match.recommendedProjects
            .map(
              ({ project, skills }) =>
                `${project} (${skills} ${skills === 1 ? 'skill' : 'skills'})`,
            )
            .join(', ')}
        </p>
      )}
      {rejected && <p className="text-sm text-amber-700 dark:text-amber-400">{rejected}</p>}
    </div>
  );
}

/** How the job's skills line up with the user's facts, and the way to run it (again). */
export function MatchPanel({ job }: { job: Job }) {
  const queryClient = useQueryClient();
  const run = useMutation({
    mutationFn: () => matchJob(job.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['jobs', job.id], updated);
      void queryClient.invalidateQueries({ queryKey: JOBS_KEY, exact: true });
    },
  });

  const analysed = job.extractionStatus === 'DONE';
  const busy = isAnalysing(job.matchStatus);
  const noFacts = run.error instanceof ApiError && run.error.message === NO_FACTS;

  return (
    <section className="flex max-w-2xl flex-col gap-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          Match with my facts
          <ExtractionBadge
            status={job.matchStatus}
            error={job.matchError}
            runningText="Matching"
            failedText="Match failed"
          />
        </h2>
        {!busy && (
          <button
            type="button"
            onClick={() => run.mutate()}
            disabled={!analysed || run.isPending}
            title={analysed ? undefined : 'Analyse the post first.'}
            className="rounded-lg border border-zinc-300 px-3 py-1 text-sm disabled:opacity-60 dark:border-zinc-700"
          >
            {run.isPending ? 'Queuing…' : job.matchStatus === 'NONE' ? 'Match' : 'Re-match'}
          </button>
        )}
      </div>

      {!analysed && job.matchStatus === 'NONE' && (
        <p className="text-sm text-zinc-500">Analyse the post first.</p>
      )}
      {noFacts ? (
        <p className="text-sm">
          {NO_FACTS}{' '}
          <Link href="/facts" className="font-medium underline">
            Go to My facts
          </Link>
        </p>
      ) : (
        run.isError && <ApiErrorBox error={run.error} onDismiss={() => run.reset()} />
      )}
      {job.matchStatus === 'FAILED' && job.matchError && (
        <p className="text-sm text-red-600">{job.matchError}</p>
      )}
      {job.match && <MatchResult job={job} match={job.match} />}
    </section>
  );
}
