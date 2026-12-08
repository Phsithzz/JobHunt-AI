/** Pages that need a signed-in user; the proxy sends everyone else to /login. */
const PROTECTED = /^\/(jobs|facts|connect)(\/|$)/;

export function isProtectedPath(pathname: string): boolean {
  return PROTECTED.test(pathname);
}
