import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { UserMenu } from '@/components/user-menu';

const navLink = 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100';

/** The signed-in pages (/jobs, /facts, /connect) share this header. */
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-3">
          <nav className="flex items-center gap-6 text-sm">
            <Link href="/jobs" className="text-base font-semibold tracking-tight">
              JobHunt AI
            </Link>
            <Link href="/jobs" className={navLink}>
              Jobs
            </Link>
            <Link href="/facts" className={navLink}>
              My facts
            </Link>
            <Link href="/connect" className={navLink}>
              Connect Claude
            </Link>
          </nav>
          {/* Reads the session: keep it behind a boundary so the rest of the page is not held up. */}
          <Suspense fallback={<span className="text-sm text-zinc-400">…</span>}>
            <UserMenu />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-6 py-8">
        {children}
      </main>
    </div>
  );
}
