import type { Metadata } from 'next';
import { Suspense } from 'react';
import { JobDetail } from '@/components/job-detail';

export const metadata: Metadata = { title: 'Job · JobHunt AI' };

export default function JobPage() {
  return (
    // The id is only known per request.
    <Suspense fallback={<p className="text-zinc-500">Loading…</p>}>
      <JobDetail />
    </Suspense>
  );
}
