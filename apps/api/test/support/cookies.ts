import type { Response } from 'supertest';

/** The raw `Set-Cookie` line for one cookie, or undefined if the response did not set it. */
export function setCookieLine(res: Response, name: string): string | undefined {
  const header = res.headers['set-cookie'] as unknown as string[] | string | undefined;
  const lines = Array.isArray(header) ? header : header ? [header] : [];
  return lines.find((line) => line.startsWith(`${name}=`));
}

/** The value part of a `Set-Cookie` line. */
export function cookieValue(res: Response, name: string): string | undefined {
  return setCookieLine(res, name)
    ?.split(';')[0]
    .slice(name.length + 1);
}
