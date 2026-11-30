import { accessTokenExpiresAt, applySetCookies, refreshOutcome, shouldRefresh } from './session';

describe('refreshOutcome', () => {
  it('treats a 2xx as refreshed and only a 401 as signed out', () => {
    expect(refreshOutcome(200)).toBe('refreshed');
    expect(refreshOutcome(401)).toBe('signed-out');
  });

  it.each([429, 500, 502, 503])(
    'treats %i as the api being unavailable, not as a lost session',
    (status) => {
      expect(refreshOutcome(status)).toBe('unavailable');
    },
  );
});

const base64url = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const fakeJwt = (payload: object) =>
  `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url(payload)}.sig`;

const NOW = 1_800_000_000;

describe('accessTokenExpiresAt', () => {
  it('reads exp from the payload without checking the signature', () => {
    expect(accessTokenExpiresAt(fakeJwt({ sub: 'u1', exp: NOW }))).toBe(NOW);
  });

  it('returns null for something that is not a JWT', () => {
    expect(accessTokenExpiresAt('abc')).toBeNull();
    expect(accessTokenExpiresAt('a.not-json.c')).toBeNull();
    expect(accessTokenExpiresAt(fakeJwt({ sub: 'u1' }))).toBeNull();
  });
});

describe('shouldRefresh', () => {
  it('is true when there is no access token', () => {
    expect(shouldRefresh(undefined, NOW)).toBe(true);
  });

  it('is true when the token expires within the skew', () => {
    expect(shouldRefresh(fakeJwt({ exp: NOW + 59 }), NOW)).toBe(true);
  });

  it('is false while the token is fresh', () => {
    expect(shouldRefresh(fakeJwt({ exp: NOW + 600 }), NOW)).toBe(false);
  });

  it('is true for a malformed token', () => {
    expect(shouldRefresh('garbage', NOW)).toBe(true);
  });
});

describe('applySetCookies', () => {
  it('replaces the value of a cookie the request already had', () => {
    expect(applySetCookies('a=1; access_token=old', ['access_token=new; Path=/; HttpOnly'])).toBe(
      'a=1; access_token=new',
    );
  });

  it('adds a cookie the request did not have', () => {
    expect(applySetCookies('a=1', ['refresh_token=r; Path=/'])).toBe('a=1; refresh_token=r');
  });

  it('removes a cookie cleared with Max-Age=0', () => {
    expect(applySetCookies('a=1; access_token=old', ['access_token=; Path=/; Max-Age=0'])).toBe(
      'a=1',
    );
  });

  it('removes a cookie cleared with an Expires date in the past', () => {
    expect(
      applySetCookies('access_token=old; a=1', [
        'access_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT',
      ]),
    ).toBe('a=1');
  });

  it('keeps values that contain "="', () => {
    expect(applySetCookies('t=abc==', ['x=1'])).toBe('t=abc==; x=1');
  });
});
