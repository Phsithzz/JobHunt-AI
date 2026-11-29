import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { AuthForm } from '@/components/auth-form';

export const metadata: Metadata = { title: 'Create account · JobHunt AI' };

export default function RegisterPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col gap-6 px-6 py-24">
      <h1 className="text-2xl font-semibold tracking-tight">Create an account</h1>
      <Suspense fallback={null}>
        <AuthForm mode="register" />
      </Suspense>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Already have one?{' '}
        <Link href="/login" className="font-medium underline">
          Sign in
        </Link>
      </p>
    </main>
  );
}
