import { isProtectedPath } from './protected-paths';

describe('isProtectedPath', () => {
  it.each(['/jobs', '/jobs/abc', '/jobs/new', '/facts', '/facts/', '/connect', '/connect/x'])(
    '%s needs a session',
    (path) => {
      expect(isProtectedPath(path)).toBe(true);
    },
  );

  it.each(['/', '/login', '/register', '/jobsite', '/factsheet', '/connector'])(
    '%s is public',
    (path) => {
      expect(isProtectedPath(path)).toBe(false);
    },
  );
});
