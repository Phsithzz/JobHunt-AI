// Prisma 7.10 looks for `prisma7.config.ts` by default (so it can sit beside a Prisma 8 config).
// The CLI does not read .env by itself, hence dotenv.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // process.env (not env()) so `prisma generate` also works in CI where no database exists.
    url: process.env['DATABASE_URL'],
  },
});
