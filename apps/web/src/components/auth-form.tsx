'use client';

import { loginSchema, registerSchema } from '@jobhunt/shared';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { z } from 'zod';
import { login, register } from '@/lib/api/auth';
import { ApiError } from '@/lib/api/core';
import { safeNextPath } from '@/lib/safe-next';

type Mode = 'login' | 'register';
type Field = 'email' | 'password';

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 429) return 'Too many attempts. Try again in a minute.';
    if (error.status >= 500) return 'Something went wrong on our side. Please try again.';
    return error.message; // 401/409 texts and network/timeout messages are written for people
  }
  return 'Something went wrong. Please try again.';
}

const inputClass =
  'w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-900 outline-none focus:border-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50';

/** Sign-in and sign-up form. Validates with the same Zod schema the api uses. */
export function AuthForm({ mode }: { mode: Mode }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const schema = mode === 'login' ? loginSchema : registerSchema;
    const parsed = schema.safeParse(Object.fromEntries(new FormData(form)));
    if (!parsed.success) {
      const { fieldErrors: errors } = z.flattenError(parsed.error);
      setFieldErrors({ email: errors.email?.[0], password: errors.password?.[0] });
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setPending(true);
    try {
      await (mode === 'login' ? login(parsed.data) : register(parsed.data));
      // Next keeps this page alive after we leave it, so leave it clean: no password in the
      // hidden form and no "Please wait" when the user comes back after signing out.
      form.reset();
      router.replace(safeNextPath(searchParams.get('next')));
      router.refresh();
    } catch (error) {
      setFormError(messageFor(error));
    } finally {
      setPending(false);
    }
  }

  const field = (name: Field, label: string, type: string, autoComplete: string) => (
    <label className="flex flex-col gap-1">
      <span className="text-sm font-medium">{label}</span>
      <input
        name={name}
        type={type}
        autoComplete={autoComplete}
        aria-invalid={Boolean(fieldErrors[name])}
        aria-describedby={fieldErrors[name] ? `${name}-error` : undefined}
        className={inputClass}
      />
      {fieldErrors[name] && (
        <span id={`${name}-error`} className="text-sm text-red-600">
          {fieldErrors[name]}
        </span>
      )}
    </label>
  );

  // method="post": if the page's JavaScript never runs (a dev server opened from another host, a
  // chunk that fails to load), the browser submits the form itself, and a GET would put the
  // password in the URL, the browser history and server logs.
  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {field('email', 'Email', 'email', 'email')}
      {field(
        'password',
        'Password',
        'password',
        mode === 'login' ? 'current-password' : 'new-password',
      )}
      {formError && (
        <p
          role="alert"
          className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
        >
          {formError}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-zinc-900 px-4 py-2 font-medium text-white disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900"
      >
        {pending ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
      </button>
    </form>
  );
}
