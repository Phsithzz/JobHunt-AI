import Link from 'next/link';
import { Suspense } from 'react';
import { UserMenu } from '@/components/user-menu';

export default function JobsLayout({ children }: LayoutProps<'/jobs'>) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-zinc-200 dark:border-zinc-800">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-3">
          <Link href="/jobs" className="font-semibold tracking-tight">
            JobHunt AI
          </Link>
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
