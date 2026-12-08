import { bearerToken } from './bearer';

const withAuth = (authorization?: string) => ({ headers: { authorization } });

describe('bearerToken', () => {
  it('reads the token after "Bearer "', () => {
    expect(bearerToken(withAuth('Bearer jh_abc'))).toBe('jh_abc');
    expect(bearerToken(withAuth('bearer jh_abc'))).toBe('jh_abc'); // the scheme ignores case
  });

  it('is null without a bearer token', () => {
    expect(bearerToken(withAuth())).toBeNull();
    expect(bearerToken(withAuth('Basic dXNlcjpwYXNz'))).toBeNull();
    expect(bearerToken(withAuth('Bearer '))).toBeNull();
  });
});
