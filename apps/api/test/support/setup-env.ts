import { testDatabaseUrl } from './test-db-url';

// Runs before each test file loads AppModule. dotenv never overrides variables that are already
// set, so apps/api/.env (the dev database) cannot leak into the tests.
process.env.DATABASE_URL = testDatabaseUrl();
process.env.JWT_ACCESS_SECRET = 'test-only-secret-at-least-32-characters-long';
process.env.NODE_ENV = 'test';
process.env.EXTRACTION_WORKER = 'off'; // e2e tests drive the worker with runOnce()
process.env.REMINDER_WORKER = 'off'; // e2e tests send reminders with runOnce(now)
