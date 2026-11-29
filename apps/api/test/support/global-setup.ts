import { execSync } from 'node:child_process';
import path from 'node:path';
import { Client } from 'pg';
import { testDatabaseUrl } from './test-db-url';

const DUPLICATE_DATABASE = '42P04';

/** Creates the test database if needed and applies the migrations, once per test run. */
export default async function globalSetup(): Promise<void> {
  const url = testDatabaseUrl();
  const name = new URL(url).pathname.slice(1); // checked by testDatabaseUrl(), safe to quote

  const admin = new URL(url);
  admin.pathname = '/postgres';
  admin.search = '';
  const client = new Client({ connectionString: admin.toString() });
  await client.connect();
  try {
    await client.query(`CREATE DATABASE "${name}"`);
  } catch (error) {
    if ((error as { code?: string }).code !== DUPLICATE_DATABASE) throw error;
  } finally {
    await client.end();
  }

  execSync('pnpm exec prisma migrate deploy', {
    cwd: path.resolve(__dirname, '../..'),
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}
