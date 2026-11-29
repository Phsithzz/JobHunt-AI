import { safeNextPath } from './safe-next';

describe('safeNextPath', () => {
  it('keeps a path on this site', () => {
    expect(safeNextPath('/jobs/abc')).toBe('/jobs/abc');
    expect(safeNextPath('/jobs?status=APPLIED')).toBe('/jobs?status=APPLIED');
  });

  it.each([
    ['an absolute URL', 'https://evil.example'],
    ['a protocol-relative URL', '//evil.example'],
    ['a backslash trick', '/\\evil.example'],
    ['a relative path', 'jobs'],
    ['an empty value', ''],
  ])('falls back to /jobs for %s', (_label, value) => {
    expect(safeNextPath(value)).toBe('/jobs');
  });

  it('falls back to /jobs when there is no value', () => {
    expect(safeNextPath(null)).toBe('/jobs');
    expect(safeNextPath(undefined)).toBe('/jobs');
  });
});
