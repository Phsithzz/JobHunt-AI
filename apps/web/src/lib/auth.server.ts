import 'server-only';
import { redirect } from 'next/navigation';
import { authResponseSchema, type User } from '@jobhunt/shared';
import { ApiError } from './api/core';
import { serverApi } from './api/server';

/**
 * The signed-in user, for Server Components. Reads cookies, so call it inside a <Suspense>
 * boundary. Sends the user to /login when the api says the session is gone.
 */
export async function getCurrentUser(): Promise<User> {
  try {
    const { user } = await serverApi('/api/auth/me', { schema: authResponseSchema });
    return user;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect('/login');
    throw error;
  }
}
