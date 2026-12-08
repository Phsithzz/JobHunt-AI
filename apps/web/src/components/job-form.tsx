'use client';

import { createJobSchema, JOB_STATUSES, updateJobSchema, type Job } from '@jobhunt/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent, type ReactNode } from 'react';
import { z } from 'zod';
import { createJob, updateJob } from '@/lib/api/jobs';
import { fromLocalInput, toLocalInput } from '@/lib/interview';
import { errorMessage } from './api-error-box';
import { JOBS_KEY, STATUS_LABELS } from './job-board';

type Props = { mode: 'create' } | { mode: 'edit'; job: Job };

const inputClass =
  'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50';

/**
 * Reads the form into the shape the api expects. An empty optional field is left out when
 * creating and sent as null when editing, which clears it.
 */
function readForm(form: HTMLFormElement, editing: boolean) {
  const data = new FormData(form);
  const text = (name: string) => String(data.get(name) ?? '').trim();
  const empty = editing ? null : undefined;
  const optionalText = (name: string) => text(name) || empty;
  const optionalInt = (name: string) => (text(name) === '' ? empty : Number(text(name)));
  return {
    // Optional: with a pasted post the AI fills them in (only while they are still empty).
    title: optionalText('title'),
    company: optionalText('company'),
    sourceUrl: optionalText('sourceUrl'),
    rawText: String(data.get('rawText') ?? ''),
    salaryMin: optionalInt('salaryMin'),
    salaryMax: optionalInt('salaryMax'),
    notes: optionalText('notes'),
    ...(editing && { status: text('status'), interviewAt: fromLocalInput(text('interviewAt')) }),
  };
}

export function JobForm(props: Props) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const editing = props.mode === 'edit';
  const job = editing ? props.job : undefined;
  const [fieldErrors, setFieldErrors] = useState<Record<string, string | undefined>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);

  function showErrors(error: z.ZodError) {
    const flat = z.flattenError(error);
    const firstPerField = Object.entries(flat.fieldErrors).map(([name, messages]) => [
      name,
      (messages as string[] | undefined)?.[0],
    ]);
    setFieldErrors(Object.fromEntries(firstPerField));
    setFormError(flat.formErrors[0] ?? null);
  }

  /** Runs one api call with the pending and error state around it. */
  async function submit(call: () => Promise<void>) {
    setFieldErrors({});
    setFormError(null);
    setPending(true);
    try {
      await call();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const values = readForm(event.currentTarget, editing);

    if (job) {
      const parsed = updateJobSchema.safeParse(values);
      if (!parsed.success) return showErrors(parsed.error);
      await submit(async () => {
        const updated = await updateJob(job.id, parsed.data);
        queryClient.setQueryData(['jobs', job.id], updated);
        await queryClient.invalidateQueries({ queryKey: JOBS_KEY, exact: true });
        setSaved(true);
      });
      return;
    }

    const parsed = createJobSchema.safeParse(values);
    if (!parsed.success) return showErrors(parsed.error);
    await submit(async () => {
      await createJob(parsed.data);
      await queryClient.invalidateQueries({ queryKey: JOBS_KEY, exact: true });
      router.push('/jobs');
    });
  }

  const field = (name: string, label: string, input: ReactNode) => (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      {input}
      {fieldErrors[name] && <span className="text-sm text-red-600">{fieldErrors[name]}</span>}
    </label>
  );

  const postField = field(
    'rawText',
    editing ? 'Job post' : 'Job post (paste the whole ad)',
    <textarea
      name="rawText"
      rows={editing ? 8 : 12}
      defaultValue={job?.rawText}
      placeholder={
        editing ? undefined : 'Paste the job ad here. The AI reads it in the background.'
      }
      className={inputClass}
    />,
  );
  const optionalHint = ' (optional when you paste the post)';

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-2xl flex-col gap-4">
      {/* Creating: the post comes first, because it is often all the user needs to give. */}
      {!editing && postField}
      <div className="grid gap-4 sm:grid-cols-2">
        {field(
          'title',
          `Job title${optionalHint}`,
          <input name="title" defaultValue={job?.title ?? ''} className={inputClass} />,
        )}
        {field(
          'company',
          `Company${optionalHint}`,
          <input name="company" defaultValue={job?.company ?? ''} className={inputClass} />,
        )}
      </div>
      {field(
        'sourceUrl',
        'Link to the post (optional)',
        <input
          name="sourceUrl"
          type="url"
          defaultValue={job?.sourceUrl ?? ''}
          className={inputClass}
        />,
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {field(
          'salaryMin',
          'Salary from (THB/month)',
          <input
            name="salaryMin"
            type="number"
            min={0}
            step={1}
            defaultValue={job?.salaryMin ?? ''}
            className={inputClass}
          />,
        )}
        {field(
          'salaryMax',
          'Salary to (THB/month)',
          <input
            name="salaryMax"
            type="number"
            min={0}
            step={1}
            defaultValue={job?.salaryMax ?? ''}
            className={inputClass}
          />,
        )}
        {editing &&
          field(
            'status',
            'Status',
            <select name="status" defaultValue={job?.status} className={inputClass}>
              {JOB_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                </option>
              ))}
            </select>,
          )}
        {editing &&
          field(
            'interviewAt',
            'Interview (optional)',
            <input
              name="interviewAt"
              type="datetime-local"
              defaultValue={toLocalInput(job?.interviewAt ?? null)}
              className={inputClass}
            />,
          )}
      </div>
      {editing && postField}
      {field(
        'notes',
        'Notes (optional)',
        <textarea name="notes" rows={3} defaultValue={job?.notes ?? ''} className={inputClass} />,
      )}
      {formError && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          {formError}
        </p>
      )}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
        >
          {pending ? 'Saving…' : editing ? 'Save changes' : 'Add job'}
        </button>
        {saved && (
          <span role="status" className="text-sm text-emerald-600">
            Saved
          </span>
        )}
      </div>
    </form>
  );
}
