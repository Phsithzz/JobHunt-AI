import type { Metadata } from 'next';
import Link from 'next/link';
import { JobBoard } from '@/components/job-board';

export const metadata: Metadata = { title: 'Your jobs · JobHunt AI' };

export default function JobsPage() {
  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Your jobs</h1>
        <Link
          href="/jobs/new"
          className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Add job
        </Link>
      </div>
      <JobBoard />
    </>
  );
}
