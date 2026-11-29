import Link from 'next/link';
import { Suspense } from 'react';
import { ApiStatus } from '@/components/api-status';

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-8 px-6 py-24">
      <header className="flex flex-col gap-3">
        <h1 className="text-4xl font-semibold tracking-tight">JobHunt AI</h1>
        <p className="text-lg text-zinc-600 dark:text-zinc-400">
          Paste a job post, see what it really asks for, and match it against evidence from your own
          projects.
        </p>
        <div className="mt-2 flex gap-3">
          <Link
            href="/register"
            className="rounded-lg bg-zinc-900 px-4 py-2 font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
          >
            Create account
          </Link>
          <Link
            href="/login"
            className="rounded-lg border border-zinc-300 px-4 py-2 font-medium dark:border-zinc-700"
          >
            Sign in
          </Link>
        </div>
      </header>

      <section className="rounded-xl border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-zinc-500">
          System status
        </h2>
        {/* The status is fetched per request, so it streams in after the static shell. */}
        <Suspense fallback={<p className="text-zinc-500">Checking the API…</p>}>
          <ApiStatus />
        </Suspense>
      </section>
    </main>
  );
}
