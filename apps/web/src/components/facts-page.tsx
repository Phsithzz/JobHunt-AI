'use client';

import { createFactSchema, updateFactSchema, type Fact } from '@jobhunt/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { z } from 'zod';
import { createFact, deleteFact, FACTS_KEY, listFacts, updateFact } from '@/lib/api/facts';
import { groupByProject, parseTags } from '@/lib/facts';
import { ApiErrorBox, errorMessage } from './api-error-box';

const inputClass =
  'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50';
const buttonClass =
  'rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900';
const linkButton = 'text-sm text-zinc-600 hover:underline dark:text-zinc-400';

interface Draft {
  project: string;
  statement: string;
  source: string;
  tags: string;
}

const draftOf = (fact: Fact): Draft => ({
  project: fact.project,
  statement: fact.statement,
  source: fact.source ?? '',
  tags: fact.tags.join(', '),
});

const valuesOf = (draft: Draft) => ({
  project: draft.project,
  statement: draft.statement,
  source: draft.source,
  tags: parseTags(draft.tags),
});

/** The first message per field, from a failed schema check. */
function fieldErrors(error: z.ZodError): Record<string, string | undefined> {
  const flat = z.flattenError(error);
  return Object.fromEntries(
    Object.entries(flat.fieldErrors).map(([name, messages]) => [name, (messages as string[])[0]]),
  );
}

/** Ctrl+Enter (⌘+Enter) in the statement saves, so facts can be added one after another. */
function submitOnCtrlEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  }
}

/** A fact change can make job matches stale: refresh facts and jobs. */
function useRefresh() {
  const queryClient = useQueryClient();
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: FACTS_KEY }),
      queryClient.invalidateQueries({ queryKey: ['jobs'] }),
    ]);
}

function FactFields({
  draft,
  onChange,
  errors,
  projects,
  statementRef,
}: {
  draft: Draft;
  onChange: (draft: Draft) => void;
  errors: Record<string, string | undefined>;
  projects: string[];
  statementRef?: React.Ref<HTMLTextAreaElement>;
}) {
  const field = (name: keyof Draft) => ({
    value: draft[name],
    onChange: (event: { target: { value: string } }) =>
      onChange({ ...draft, [name]: event.target.value }),
  });
  const error = (name: string) =>
    errors[name] && <span className="text-sm text-red-600">{errors[name]}</span>;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1 text-sm">
        Project
        <input className={inputClass} list="fact-projects" {...field('project')} />
        <datalist id="fact-projects">
          {projects.map((project) => (
            <option key={project} value={project} />
          ))}
        </datalist>
        {error('project')}
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Where to check it (optional)
        <input className={inputClass} placeholder="Repo or link" {...field('source')} />
        {error('source')}
      </label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        What you did
        <textarea
          ref={statementRef}
          rows={2}
          className={inputClass}
          placeholder="Wrote 28 integration tests with Jest and Supertest against a test database."
          onKeyDown={submitOnCtrlEnter}
          {...field('statement')}
        />
        {error('statement')}
      </label>
      <label className="flex flex-col gap-1 text-sm sm:col-span-2">
        Tags (comma-separated)
        <input
          className={inputClass}
          placeholder="Jest, Supertest, PostgreSQL"
          {...field('tags')}
        />
        {error('tags')}
      </label>
    </div>
  );
}

function AddFactForm({ projects }: { projects: string[] }) {
  const refresh = useRefresh();
  const statementRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState<Draft>({ project: '', statement: '', source: '', tags: '' });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const add = useMutation({
    mutationFn: createFact,
    onSuccess: async () => {
      // Keep the project, source and tags: the next fact is usually about the same project.
      setDraft((current) => ({ ...current, statement: '' }));
      statementRef.current?.focus();
      await refresh();
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = createFactSchema.safeParse(valuesOf(draft));
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    add.mutate(parsed.data);
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <h2 className="font-medium">Add a fact</h2>
      <FactFields
        draft={draft}
        onChange={setDraft}
        errors={errors}
        projects={projects}
        statementRef={statementRef}
      />
      {add.isError && <p className="text-sm text-red-600">{errorMessage(add.error)}</p>}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={add.isPending} className={buttonClass}>
          {add.isPending ? 'Saving…' : 'Add fact'}
        </button>
        <span className="text-xs text-zinc-500">Ctrl+Enter in the statement also adds it.</span>
      </div>
    </form>
  );
}

function FactRow({ fact, projects }: { fact: Fact; projects: string[] }) {
  const refresh = useRefresh();
  const [editing, setEditing] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [confirming, setConfirming] = useState(false);
  const save = useMutation({
    mutationFn: (input: z.infer<typeof updateFactSchema>) => updateFact(fact.id, input),
    onSuccess: async () => {
      setEditing(null);
      await refresh();
    },
  });
  const remove = useMutation({ mutationFn: () => deleteFact(fact.id), onSuccess: refresh });

  if (editing) {
    const onSubmit = (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const parsed = updateFactSchema.safeParse(valuesOf(editing));
      if (!parsed.success) {
        setErrors(fieldErrors(parsed.error));
        return;
      }
      setErrors({});
      save.mutate(parsed.data);
    };
    return (
      <li>
        <form onSubmit={onSubmit} className="flex flex-col gap-3 py-3">
          <FactFields draft={editing} onChange={setEditing} errors={errors} projects={projects} />
          {save.isError && <p className="text-sm text-red-600">{errorMessage(save.error)}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={save.isPending} className={buttonClass}>
              Save
            </button>
            <button type="button" onClick={() => setEditing(null)} className={linkButton}>
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex flex-col gap-1 py-3">
      <p>{fact.statement}</p>
      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
        {fact.tags.map((tag) => (
          <span key={tag} className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">
            {tag}
          </span>
        ))}
        {fact.source && <span className="break-all">Source: {fact.source}</span>}
      </div>
      <div className="flex gap-3">
        {confirming ? (
          <>
            <span className="text-sm">Delete this fact?</span>
            <button
              type="button"
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
              className="text-sm font-medium text-red-600 hover:underline"
            >
              Confirm
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={linkButton}>
              Cancel
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => setEditing(draftOf(fact))} className={linkButton}>
              Edit
            </button>
            <button type="button" onClick={() => setConfirming(true)} className={linkButton}>
              Delete
            </button>
          </>
        )}
      </div>
      {remove.isError && <p className="text-sm text-red-600">{errorMessage(remove.error)}</p>}
    </li>
  );
}

/** The user's evidence: short checkable statements the AI may cite when matching and chatting. */
export function FactsPage() {
  const facts = useQuery({ queryKey: FACTS_KEY, queryFn: ({ signal }) => listFacts(signal) });
  const groups = groupByProject(facts.data ?? []);
  const projects = groups.map((group) => group.project);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">My facts</h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          The AI only says you have a skill when one of these facts shows it, and it cites the fact.
        </p>
      </div>
      <AddFactForm projects={projects} />
      {facts.isPending && <p className="text-zinc-500">Loading…</p>}
      {facts.isError && <ApiErrorBox error={facts.error} onRetry={() => facts.refetch()} />}
      {facts.isSuccess && groups.length === 0 && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          No facts yet. A good fact is one statement someone could check, with where to see it:
          “Wrote 28 integration tests with Jest and Supertest” and the repo link as the source.
        </p>
      )}
      {groups.map((group) => (
        <section key={group.project} className="flex flex-col">
          <h2 className="font-medium">{group.project}</h2>
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {group.facts.map((fact) => (
              <FactRow key={fact.id} fact={fact} projects={projects} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
