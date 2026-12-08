'use client';

import { JOB_STATUSES, type Job, type JobStatus } from '@jobhunt/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { listJobs, updateJob } from '@/lib/api/jobs';
import { jobTitle, pollInterval } from '@/lib/extraction';
import { formatInterview } from '@/lib/interview';
import { ApiErrorBox } from './api-error-box';
import { ExtractionBadge } from './extraction-badge';

export const STATUS_LABELS: Record<JobStatus, string> = {
  SAVED: 'Saved',
  APPLIED: 'Applied',
  INTERVIEW: 'Interview',
  OFFER: 'Offer',
  REJECTED: 'Rejected',
};

export const JOBS_KEY = ['jobs'] as const;

function JobCard({ job, onMove }: { job: Job; onMove: (status: JobStatus) => void }) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950">
      <Link href={`/jobs/${job.id}`} className="font-medium hover:underline">
        {jobTitle(job)}
      </Link>
      {job.company && (
        <span className="text-sm text-zinc-600 dark:text-zinc-400">{job.company}</span>
      )}
      {job.interviewAt && (
        <span className="text-sm font-medium text-indigo-700 dark:text-indigo-300">
          Interview {formatInterview(job.interviewAt)}
        </span>
      )}
      <ExtractionBadge status={job.extractionStatus} error={job.extractionError} />
      <label className="flex items-center gap-2 text-sm">
        <span className="sr-only">Status of {jobTitle(job)}</span>
        <select
          value={job.status}
          onChange={(event) => onMove(event.target.value as JobStatus)}
          className="rounded border border-zinc-300 bg-transparent px-2 py-1 dark:border-zinc-700"
        >
          {JOB_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_LABELS[status]}
            </option>
          ))}
        </select>
      </label>
    </li>
  );
}

/** Five columns, one per status. Moving a card updates it at once and rolls back if the api says no. */
export function JobBoard() {
  const queryClient = useQueryClient();
  const jobs = useQuery({
    queryKey: JOBS_KEY,
    queryFn: ({ signal }) => listJobs(undefined, signal),
    // Poll only while a pasted post is being analysed, so its card fills in by itself.
    refetchInterval: (query) => pollInterval(query.state.data),
  });

  const move = useMutation({
    mutationFn: ({ id, status }: { id: string; status: JobStatus }) => updateJob(id, { status }),
    onMutate: async ({ id, status }) => {
      await queryClient.cancelQueries({ queryKey: JOBS_KEY });
      const previous = queryClient.getQueryData<Job[]>(JOBS_KEY);
      queryClient.setQueryData<Job[]>(JOBS_KEY, (current) =>
        current?.map((job) => (job.id === id ? { ...job, status } : job)),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      if (context?.previous) queryClient.setQueryData(JOBS_KEY, context.previous);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: JOBS_KEY, exact: true }),
  });

  if (jobs.isPending) return <p className="text-zinc-500">Loading your jobs…</p>;
  // Nothing loaded yet: the error is all there is to show.
  if (jobs.isError && !jobs.data) {
    return <ApiErrorBox error={jobs.error} onRetry={() => jobs.refetch()} />;
  }

  return (
    <div className="flex flex-col gap-4">
      {/* A failed move or background refresh keeps the board on screen with a note above it. */}
      {move.isError ? (
        <ApiErrorBox error={move.error} onDismiss={() => move.reset()} />
      ) : (
        jobs.isError && <ApiErrorBox error={jobs.error} onRetry={() => jobs.refetch()} />
      )}
      <div className="grid auto-cols-[minmax(12rem,1fr)] grid-flow-col gap-4 overflow-x-auto pb-4">
        {JOB_STATUSES.map((status) => {
          const column = jobs.data.filter((job) => job.status === status);
          return (
            <section
              key={status}
              aria-label={STATUS_LABELS[status]}
              className="flex flex-col gap-3 rounded-xl bg-zinc-100 p-3 dark:bg-zinc-900"
            >
              <h2 className="flex items-center justify-between text-sm font-semibold">
                {STATUS_LABELS[status]}
                <span className="text-zinc-500">{column.length}</span>
              </h2>
              {column.length === 0 ? (
                <p className="text-sm text-zinc-500">No jobs</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {column.map((job) => (
                    <JobCard
                      key={job.id}
                      job={job}
                      onMove={(next) => move.mutate({ id: job.id, status: next })}
                    />
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
