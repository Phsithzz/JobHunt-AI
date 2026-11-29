const DEFAULT_TEST_DATABASE_URL = 'postgresql://jobhunt:jobhunt@localhost:5433/jobhunt_test';

/**
 * The database the e2e tests use. Its name must end in `_test`: the tests truncate every table,
 * so pointing them at the dev database by mistake would wipe it.
 */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_DATABASE_URL;
  const name = new URL(url).pathname.slice(1);
  if (!/^[a-z0-9_]+_test$/.test(name)) {
    throw new Error(`Refusing to run e2e tests against "${name}": the name must end in _test`);
  }
  return url;
}
