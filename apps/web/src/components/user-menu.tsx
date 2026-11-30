import { getCurrentUser } from '@/lib/auth.server';
import { LogoutButton } from './logout-button';

/** Server Component: reads the session, so render it inside <Suspense>. */
export async function UserMenu() {
  const user = await getCurrentUser();
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="text-zinc-600 dark:text-zinc-400">{user.email}</span>
      <LogoutButton />
    </div>
  );
}
