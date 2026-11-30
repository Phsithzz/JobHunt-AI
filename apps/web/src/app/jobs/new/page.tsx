import type { Metadata } from 'next';
import Link from 'next/link';
import { JobForm } from '@/components/job-form';

export const metadata: Metadata = { title: 'Add a job · JobHunt AI' };

export default function NewJobPage() {
  return (
    <>
      <Link href="/jobs" className="text-sm text-zinc-600 hover:underline dark:text-zinc-400">
        ← Back to the board
      </Link>
      <h1 className="text-2xl font-semibold tracking-tight">Add a job</h1>
      <JobForm mode="create" />
    </>
  );
}
