'use client';

import { createAccessTokenSchema, type AccessToken } from '@jobhunt/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { createToken, listTokens, revokeToken, TOKENS_KEY } from '@/lib/api/tokens';
import { claudeCodeCommand, claudeDesktopConfig } from '@/lib/connect';
import { ApiErrorBox } from './api-error-box';

const inputClass =
  'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50';
const buttonClass =
  'rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900';
const linkButton = 'text-sm text-zinc-600 hover:underline dark:text-zinc-400';
const muted = 'text-sm text-zinc-600 dark:text-zinc-400';

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** A block of text to paste somewhere, with a Copy button. `select-all` helps without a clipboard. */
function CopyBlock({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null);

  async function copy() {
    try {
      // Missing outside a secure context (a LAN address over http): fall back to selecting.
      await navigator.clipboard.writeText(value);
      setCopied('yes');
    } catch {
      setCopied('failed');
    }
    setTimeout(() => setCopied(null), 2_000);
  }

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm font-medium">{label}</span>
        <button type="button" onClick={copy} className={linkButton}>
          {copied === 'yes' ? 'Copied' : copied === 'failed' ? 'Select it and copy' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto rounded-lg bg-zinc-100 px-3 py-2 text-xs select-all dark:bg-zinc-900">
        {value}
      </pre>
    </div>
  );
}

/** The token just created: shown once, kept only in this component's state. */
function NewToken({
  token,
  origin,
  onDone,
}: {
  token: string;
  origin: string;
  onDone: () => void;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950">
      <p className="text-sm font-medium">Copy it now: it will not be shown again.</p>
      <CopyBlock label="Token" value={token} />
      <CopyBlock label="Claude Code (run in a terminal)" value={claudeCodeCommand(token, origin)} />
      <CopyBlock
        label="Claude Desktop (claude_desktop_config.json)"
        value={claudeDesktopConfig(token, origin)}
      />
      <p className={muted}>
        Replace <code>&lt;path-to-JobHunt-AI&gt;</code> with the folder JobHunt AI is in, and build
        the server once with <code>pnpm --filter @jobhunt/mcp-server build</code>.
      </p>
      <div>
        <button type="button" onClick={onDone} className={buttonClass}>
          Done
        </button>
      </div>
    </section>
  );
}

function CreateTokenForm({ onCreated }: { onCreated: (token: string) => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('Claude Code');
  const [nameError, setNameError] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: createToken,
    onSuccess: async (created) => {
      onCreated(created.token);
      await queryClient.invalidateQueries({ queryKey: TOKENS_KEY });
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = createAccessTokenSchema.safeParse({ name });
    if (!parsed.success) {
      setNameError('Give the token a name of 1–60 characters.');
      return;
    }
    setNameError(null);
    create.mutate(parsed.data.name);
  }

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-3 rounded-xl border border-zinc-200 p-4 dark:border-zinc-800"
    >
      <h2 className="font-medium">Create a token</h2>
      <label className="flex flex-col gap-1 text-sm">
        Name (it signs the notes Claude adds)
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        {nameError && <span className="text-red-600">{nameError}</span>}
      </label>
      {create.isError && <ApiErrorBox error={create.error} onDismiss={() => create.reset()} />}
      <div>
        <button type="submit" disabled={create.isPending} className={buttonClass}>
          {create.isPending ? 'Creating…' : 'Create token'}
        </button>
      </div>
    </form>
  );
}

function TokenRow({ token }: { token: AccessToken }) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const revoke = useMutation({
    mutationFn: () => revokeToken(token.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: TOKENS_KEY }),
  });

  return (
    <li className="flex flex-col gap-1 py-3">
      <div className="flex flex-wrap items-baseline gap-x-3">
        <span className="font-medium">{token.name}</span>
        <code className="text-xs text-zinc-500">jh_{token.prefix}…</code>
      </div>
      <p className="text-xs text-zinc-500">
        Created {day(token.createdAt)} ·{' '}
        {token.lastUsedAt ? `Last used ${day(token.lastUsedAt)}` : 'Never used'}
      </p>
      <div className="flex gap-3">
        {confirming ? (
          <>
            <span className="text-sm">Revoke this token? Claude loses access at once.</span>
            <button
              type="button"
              onClick={() => revoke.mutate()}
              disabled={revoke.isPending}
              className="text-sm font-medium text-red-600 hover:underline"
            >
              Confirm
            </button>
            <button type="button" onClick={() => setConfirming(false)} className={linkButton}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setConfirming(true)} className={linkButton}>
            Revoke
          </button>
        )}
      </div>
      {revoke.isError && <ApiErrorBox error={revoke.error} onDismiss={() => revoke.reset()} />}
    </li>
  );
}

/** Personal access tokens that let Claude (through the JobHunt MCP server) read and add notes. */
export function ConnectPage() {
  const tokens = useQuery({ queryKey: TOKENS_KEY, queryFn: ({ signal }) => listTokens(signal) });
  const [created, setCreated] = useState<{ token: string; origin: string } | null>(null);

  return (
    <>
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Connect Claude</h1>
        <p className={muted}>
          A token lets Claude Code or Claude Desktop read your jobs and facts and add notes to a
          job, through the JobHunt MCP server. It cannot change or delete anything else.
        </p>
        <p className={muted}>
          What Claude reads is sent to Anthropic. Revoke a token here to cut Claude off at once.
        </p>
      </div>
      {created ? (
        <NewToken token={created.token} origin={created.origin} onDone={() => setCreated(null)} />
      ) : (
        <CreateTokenForm
          onCreated={(token) => setCreated({ token, origin: window.location.origin })}
        />
      )}
      <section className="flex flex-col">
        <h2 className="font-medium">Your tokens</h2>
        {tokens.isPending && <p className="text-zinc-500">Loading…</p>}
        {tokens.isError && <ApiErrorBox error={tokens.error} onRetry={() => tokens.refetch()} />}
        {tokens.isSuccess && tokens.data.length === 0 && <p className={muted}>No tokens yet.</p>}
        {tokens.isSuccess && tokens.data.length > 0 && (
          <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {tokens.data.map((token) => (
              <TokenRow key={token.id} token={token} />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
