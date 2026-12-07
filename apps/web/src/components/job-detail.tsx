'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError } from '@/lib/api/core';
import { deleteJob, getJob } from '@/lib/api/jobs';
import { jobTitle, pollInterval } from '@/lib/extraction';
import { ApiErrorBox } from './api-error-box';
import { ExtractionPanel } from './extraction-panel';
import { JOBS_KEY } from './job-board';
import { JobChat } from './job-chat';
import { JobForm } from './job-form';
import { MatchPanel } from './match-panel';

const backLink = (
  <Link href="/jobs" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
    ← Back to the board
  </Link>
);

export function JobDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);

  const job = useQuery({
    queryKey: ['jobs', id],
    queryFn: ({ signal }) => getJob(id, signal),
    refetchInterval: (query) => pollInterval(query.state.data),
  });
  const remove = useMutation({
    mutationFn: () => deleteJob(id),
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: ['jobs', id] });
      await queryClient.invalidateQueries({ queryKey: JOBS_KEY, exact: true });
      router.push('/jobs');
    },
  });

  if (job.isPending) return <p className="text-zinc-500">Loading…</p>;
  if (job.isError) {
    const notFound = job.error instanceof ApiError && job.error.status === 404;
    return (
      <>
        {backLink}
        {notFound ? (
          <p className="text-lg">Job not found.</p>
        ) : (
          <ApiErrorBox error={job.error} onRetry={() => job.refetch()} />
        )}
      </>
    );
  }

  return (
    <>
      {backLink}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{jobTitle(job.data)}</h1>
          {job.data.company && (
            <p className="text-zinc-600 dark:text-zinc-400">{job.data.company}</p>
          )}
          {job.data.sourceUrl && (
            <a
              href={job.data.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm underline"
            >
              Open the original post
            </a>
          )}
        </div>
        {confirming ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              className="rounded-lg bg-red-600 px-3 py-1 text-sm font-medium text-white disabled:opacity-60"
            >
              {remove.isPending ? 'Deleting…' : 'Confirm delete'}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              className="rounded-lg border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
            >
              Cancel
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirming(true)}
            className="rounded-lg border border-red-300 px-3 py-1 text-sm text-red-700 dark:border-red-800 dark:text-red-400"
          >
            Delete
          </button>
        )}
      </div>
      {remove.isError && <ApiErrorBox error={remove.error} />}
      <ExtractionPanel job={job.data} />
      <MatchPanel job={job.data} />
      <JobChat jobId={job.data.id} />
      {/* Keyed by id and analysis time, not updatedAt: a save keeps the form (and its "Saved"
          note), while a finished analysis remounts it so the filled title and company show. */}
      <JobForm key={`${job.data.id}:${job.data.extractedAt ?? ''}`} mode="edit" job={job.data} />
    </>
  );
}
