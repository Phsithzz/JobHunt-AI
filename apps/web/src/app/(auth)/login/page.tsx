import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = { title: 'Sign in · JobHunt AI' };

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 py-24">
      <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
      {/* The form reads ?next=, which is only known per request. */}
      <Suspense fallback={null}>
        <AuthForm mode="login" />
      </Suspense>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        No account yet?{' '}
        <Link href="/register" className="font-medium underline">
          Create one
        </Link>
      </p>
    </main>
  );
}
