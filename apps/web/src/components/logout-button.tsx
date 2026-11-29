'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { logout } from '@/lib/api/auth';

export function LogoutButton() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [pending, setPending] = useState(false);

  async function onClick() {
    setPending(true);
    try {
      await logout();
    } finally {
      // Sign out locally even if the request failed: the cookies are httpOnly, so the next
      // page request decides whether a session is still there.
      queryClient.clear();
      router.replace('/login');
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={pending}
      className="rounded-lg border border-zinc-300 px-3 py-1 text-sm disabled:opacity-60 dark:border-zinc-700"
    >
      {pending ? 'Signing out…' : 'Sign out'}
    </button>
  );
}
