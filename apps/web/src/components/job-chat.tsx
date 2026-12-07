'use client';

import { MAX_CHAT_MESSAGE_CHARS, type ChatMessage, type Fact } from '@jobhunt/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { clearMessages, listMessages, streamChat } from '@/lib/api/chat';
import { FACTS_KEY, listFacts } from '@/lib/api/facts';
import { formatUsage } from '@/lib/chat-format';
import { splitCitations } from '@/lib/citations';
import { ApiErrorBox } from './api-error-box';
import { DeletedFactChip, FactChip, NoEvidenceChip } from './fact-chip';

const HINT =
  'Ask about this job: what it needs, how to prepare, what to ask in the interview. The AI does not know your experience yet.';
const HINT_WITH_FACTS = 'Ask about this job. Answers about your experience cite your facts.';
const WAITING = 'Waiting for the AI to finish analysing another job…';
const THINKING = 'Thinking…';

export const messagesKey = (jobId: string) => ['jobs', jobId, 'messages'] as const;

/** The answer being written. Shown until the saved version from the api takes its place. */
interface Live {
  question: string;
  userMessageId: string | null;
  assistantMessageId: string | null;
  text: string;
  waiting: boolean;
  /** The stream is over: kept on screen until the list holds the saved answer. */
  ended: boolean;
}

/** A saved answer with its citations drawn as chips. */
function CitedText({ text, facts }: { text: string; facts: ReadonlyMap<string, Fact> }) {
  return splitCitations(text, facts).map((segment, i) => {
    switch (segment.type) {
      case 'text':
        return segment.text;
      case 'fact':
        return <FactChip key={i} fact={segment.fact} />;
      case 'unknown':
        return <NoEvidenceChip key={i} />;
      case 'deleted':
        return <DeletedFactChip key={i} />;
    }
  });
}

const bubble = {
  USER: 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900',
  ASSISTANT: 'bg-zinc-100 dark:bg-zinc-800',
} as const;

function Bubble({
  role,
  text,
  note,
  noteIsError = false,
  facts,
}: {
  role: ChatMessage['role'];
  text: string;
  note?: string | null;
  noteIsError?: boolean;
  /** Given for saved answers, whose citations are fact ids. */
  facts?: ReadonlyMap<string, Fact>;
}) {
  return (
    <li
      className={`flex max-w-[85%] flex-col gap-1 ${role === 'USER' ? 'self-end' : 'self-start'}`}
    >
      {text && (
        <div className={`whitespace-pre-wrap rounded-2xl px-4 py-2 text-sm ${bubble[role]}`}>
          {facts ? <CitedText text={text} facts={facts} /> : text}
        </div>
      )}
      {note && (
        <p
          className={`text-xs ${noteIsError ? 'text-red-600 dark:text-red-400' : 'text-zinc-500'}`}
        >
          {note}
        </p>
      )}
    </li>
  );
}

function SavedMessage({
  message,
  facts,
}: {
  message: ChatMessage;
  facts: ReadonlyMap<string, Fact>;
}) {
  if (message.role === 'USER') return <Bubble role="USER" text={message.content} />;
  switch (message.status) {
    case 'FAILED':
      return (
        <Bubble
          role="ASSISTANT"
          text={message.content}
          facts={facts}
          note={message.error}
          noteIsError
        />
      );
    case 'STOPPED':
      return (
        <Bubble
          role="ASSISTANT"
          text={message.content}
          facts={facts}
          note={message.error ? `Stopped: ${message.error}` : 'Stopped'}
          noteIsError={message.error !== null}
        />
      );
    case 'STREAMING':
      return <Bubble role="ASSISTANT" text={message.content} note="Still being written…" />;
    case 'DONE':
      return (
        <Bubble
          role="ASSISTANT"
          text={message.content}
          facts={facts}
          note={message.usage && formatUsage(message.usage)}
        />
      );
  }
}

/** One conversation about the job, answered by the local model as it writes. */
export function JobChat({ jobId }: { jobId: string }) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState('');
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [confirming, setConfirming] = useState(false);
  const stopRef = useRef<AbortController | null>(null);
  const running = live !== null && !live.ended;

  // Leaving the page stops the answer; the api keeps what was written as stopped.
  useEffect(() => () => stopRef.current?.abort(), []);

  const messages = useQuery({
    queryKey: messagesKey(jobId),
    queryFn: ({ signal }) => listMessages(jobId, signal),
    // An answer still being written (another tab, or just stopped here): look again soon.
    refetchInterval: (query) =>
      !running && query.state.data?.some((m) => m.status === 'STREAMING') ? 1_000 : false,
  });
  // Citations in saved answers are fact ids: the chips need the facts themselves.
  const facts = useQuery({ queryKey: FACTS_KEY, queryFn: ({ signal }) => listFacts(signal) });
  const factsById = new Map((facts.data ?? []).map((fact) => [fact.id, fact]));

  const clear = useMutation({
    mutationFn: () => clearMessages(jobId),
    onSuccess: () => {
      setConfirming(false);
      setLive(null);
      queryClient.setQueryData(messagesKey(jobId), []);
    },
  });

  async function send() {
    const content = draft.trim();
    if (!content || running) return;
    const stop = new AbortController();
    stopRef.current = stop;
    setDraft('');
    setError(null);
    setLive({
      question: content,
      userMessageId: null,
      assistantMessageId: null,
      text: '',
      waiting: false,
      ended: false,
    });
    let started = false;
    try {
      for await (const event of streamChat(jobId, content, { signal: stop.signal })) {
        if (event.type === 'started') {
          started = true;
          const { userMessage, assistantMessageId } = event;
          setLive((l) => l && { ...l, userMessageId: userMessage.id, assistantMessageId });
        } else if (event.type === 'waiting') {
          setLive((l) => l && { ...l, waiting: true });
        } else if (event.type === 'delta') {
          setLive((l) => l && { ...l, waiting: false, text: l.text + event.text });
        }
        // done and error: the saved answer, with its usage or error, comes from the refetch
      }
    } catch (failure) {
      if (!stop.signal.aborted) {
        setError(failure);
        // Refused before anything was saved (busy, too many, too long): give the question back.
        if (!started) setDraft((current) => current || content);
      }
    } finally {
      if (stopRef.current === stop) stopRef.current = null;
      await queryClient.refetchQueries({ queryKey: messagesKey(jobId), exact: true });
      setLive((l) => l && { ...l, ended: true });
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends and Shift+Enter is a new line; an Enter that picks an IME word is neither.
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void send();
  }

  const saved = messages.data ?? [];
  const answer = live?.assistantMessageId
    ? saved.find((m) => m.id === live.assistantMessageId)
    : undefined;
  // Once the stream is over, the saved answer replaces the live one (or nothing, if none was saved).
  const showLive = live !== null && !(live.ended && answer?.status !== 'STREAMING');
  const shown = showLive
    ? saved.filter((m) => m.id !== live.userMessageId && m.id !== live.assistantMessageId)
    : saved;

  return (
    <section className="flex max-w-2xl flex-col gap-4 rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">Ask about this job</h2>
        {saved.length > 0 &&
          !running &&
          (confirming ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => clear.mutate()}
                disabled={clear.isPending}
                className="rounded-lg bg-red-600 px-3 py-1 text-sm font-medium text-white disabled:opacity-60"
              >
                {clear.isPending ? 'Clearing…' : 'Confirm'}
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
              className="rounded-lg border border-zinc-300 px-3 py-1 text-sm dark:border-zinc-700"
            >
              Start over
            </button>
          ))}
      </div>

      {messages.isPending && <p className="text-sm text-zinc-500">Loading…</p>}
      {messages.isError && (
        <ApiErrorBox error={messages.error} onRetry={() => void messages.refetch()} />
      )}
      {messages.isSuccess && shown.length === 0 && !showLive && (
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {factsById.size > 0 ? HINT_WITH_FACTS : HINT}
        </p>
      )}

      {(shown.length > 0 || showLive) && (
        <ol className="flex flex-col gap-3" aria-busy={running}>
          {shown.map((message) => (
            <SavedMessage key={message.id} message={message} facts={factsById} />
          ))}
          {showLive && (
            <>
              <Bubble role="USER" text={live.question} />
              <Bubble
                role="ASSISTANT"
                text={live.text}
                note={!live.text && !live.ended ? (live.waiting ? WAITING : THINKING) : null}
              />
            </>
          )}
        </ol>
      )}

      {clear.isError && <ApiErrorBox error={clear.error} onDismiss={() => clear.reset()} />}
      {error !== null && <ApiErrorBox error={error} onDismiss={() => setError(null)} />}

      <form
        onSubmit={(event) => {
          event.preventDefault();
          void send();
        }}
        className="flex flex-col gap-2"
      >
        <textarea
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          rows={3}
          maxLength={MAX_CHAT_MESSAGE_CHARS}
          aria-label="Your question"
          placeholder="What does this job need?"
          className="rounded-lg border border-zinc-300 bg-transparent px-3 py-2 text-sm dark:border-zinc-700"
        />
        <div className="flex justify-end">
          {running ? (
            <button
              type="button"
              onClick={() => stopRef.current?.abort()}
              className="rounded-lg border border-zinc-300 px-4 py-1.5 text-sm font-medium dark:border-zinc-700"
            >
              Stop
            </button>
          ) : (
            <button
              type="submit"
              disabled={!draft.trim()}
              className="rounded-lg bg-zinc-900 px-4 py-1.5 text-sm font-medium text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
            >
              Send
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
