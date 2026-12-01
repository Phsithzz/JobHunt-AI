'use client';

import type { Job, JobExtraction } from '@jobhunt/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { extractJob } from '@/lib/api/jobs';
import { formatExperience, formatSalary, isAnalysing } from '@/lib/extraction';
import { ApiErrorBox } from './api-error-box';
import { ExtractionBadge } from './extraction-badge';
import { JOBS_KEY } from './job-board';

const WORK_MODE: Record<JobExtraction['workMode'], string> = {
  onsite: 'On-site',
  hybrid: 'Hybrid',
  remote: 'Remote',
  unknown: 'Not stated',
};

const label = (value: string) =>
  value === 'unknown' ? 'Not stated' : value.charAt(0).toUpperCase() + value.slice(1);

function Chips({ skills }: { skills: string[] }) {
  if (skills.length === 0) return <span className="text-sm text-zinc-500">None listed</span>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {skills.map((skill) => (
        <li key={skill} className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-sm dark:bg-zinc-800">
          {skill}
        </li>
      ))}
    </ul>
  );
}

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs font-medium uppercase tracking-wide text-zinc-500">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

/** What the AI read from the post, its progress, and the way to run it again. */
export function ExtractionPanel({ job }: { job: Job }) {
  const queryClient = useQueryClient();
  const analyse = useMutation({
    mutationFn: () => extractJob(job.id),
    onSuccess: (updated) => {
      queryClient.setQueryData(['jobs', job.id], updated);
      void queryClient.invalidateQueries({ queryKey: JOBS_KEY, exact: true });
    },
  });

  const hasPost = job.rawText.trim() !== '';
  const analysing = isAnalysing(job.extractionStatus);
  const data = job.extraction;
  const button = (text: string) => (
    <button
      type="button"
      onClick={() => analyse.mutate()}
      disabled={analyse.isPending || analysing}
      className="rounded-lg border border-zinc-300 px-3 py-1 text-sm disabled:opacity-60 dark:border-zinc-700"
    >
      {analyse.isPending ? 'Queuing…' : text}
    </button>
  );

  return (
    <section className="flex max-w-2xl flex-col gap-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 font-semibold">
          AI analysis
          <ExtractionBadge status={job.extractionStatus} error={job.extractionError} />
        </h2>
        {hasPost &&
          !analysing &&
          button(job.extractionStatus === 'NONE' ? 'Analyse with AI' : 'Re-analyse')}
      </div>

      {analyse.isError && <ApiErrorBox error={analyse.error} />}
      {!hasPost && (
        <p className="text-sm text-zinc-500">
          Paste the job post into the form below to analyse it.
        </p>
      )}
      {analysing && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          This usually takes 20–40 seconds.
        </p>
      )}
      {job.extractionStatus === 'FAILED' && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {job.extractionError ?? 'The analysis failed.'} Use “Re-analyse” to try again.
        </p>
      )}
      {job.extractionStale && !analysing && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-950 dark:text-amber-300">
          The post changed after this analysis. Re-analyse to update it.
        </p>
      )}

      {job.extractionStatus === 'DONE' && data && (
        <dl className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Fact name="Required skills">
              <Chips skills={data.requiredSkills} />
            </Fact>
          </div>
          <div className="sm:col-span-2">
            <Fact name="Preferred skills">
              <Chips skills={data.preferredSkills} />
            </Fact>
          </div>
          <Fact name="Experience">
            {formatExperience(data.yearsOfExperienceMin, data.yearsOfExperienceMax)}
          </Fact>
          <Fact name="Salary">{formatSalary(data.salary)}</Fact>
          <Fact name="Location">{data.location ?? 'Not stated'}</Fact>
          <Fact name="Work mode">{WORK_MODE[data.workMode]}</Fact>
          <Fact name="Seniority">{label(data.seniority)}</Fact>
          <Fact name="Employment">{label(data.employmentType)}</Fact>
        </dl>
      )}
    </section>
  );
}
