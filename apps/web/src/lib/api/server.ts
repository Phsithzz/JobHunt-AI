import 'server-only';
import { cookies } from 'next/headers';
import { apiRequest, type RequestOptions } from './core';

/**
 * Calls the api from Server Components. The browser's cookies are not sent automatically on the
 * server, so the user's cookies are forwarded by hand. proxy.ts has already refreshed them for
 * this request, so there is no refresh here.
 */
export async function serverApi<T>(path: string, options: RequestOptions<T> = {}): Promise<T> {
  const headers = new Headers(options.headers);
  const cookieHeader = (await cookies()).toString();
  if (cookieHeader) headers.set('cookie', cookieHeader);
  return apiRequest(process.env.API_URL ?? 'http://localhost:3001', path, { ...options, headers });
}
