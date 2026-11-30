# JobHunt AI

A job-search assistant I'm building to learn how an LLM-backed web app works end to end.
Paste a job post, let a **local LLM (Ollama)** pull out what it actually asks for, and match it
against facts from your own projects. Every claim the AI makes must point at a fact you stored,
so it cannot invent experience you don't have.

> **Status: Milestone 1 (accounts and the job board).** You can sign up, sign in, and track the
> jobs you are applying to on a status board. No AI features yet — they start in Milestone 2.
> See the [roadmap](#roadmap).

## Stack

| Part      | Tech                                                                        |
| --------- | --------------------------------------------------------------------------- |
| Web       | Next.js 16 (App Router, Cache Components, `proxy.ts`), React 19, Tailwind 4 |
| Data      | TanStack Query 5 on the client, a small `fetch` client shared by every call |
| API       | NestJS 12, Prisma 7, PostgreSQL 17 + pgvector, `@nestjs/jwt`, throttler     |
| Shared    | Zod 4 schemas in `packages/shared`: forms, api validation and OpenAPI docs  |
| AI (soon) | Ollama on the local machine, behind an `LlmProvider` interface              |
| Tooling   | pnpm workspaces, Jest + Supertest, oxlint / ESLint, Prettier, Docker, CI    |

## What works today

- **Accounts:** sign up, sign in, sign out. Passwords are hashed with scrypt; the email is stored
  lowercased, so any casing signs in.
- **Job board:** add a job (title, company, link, pasted post text, salary range, notes), move it
  between Saved → Applied → Interview → Offer / Rejected, edit it, delete it. Moving a card
  updates at once and rolls back with a message if the api refuses or is down.
- **Privacy between users:** every query is scoped to the signed-in user; someone else's job id
  answers 404, exactly like one that does not exist.
- **OpenAPI docs** at http://localhost:3000/api/docs, generated from the same Zod schemas the api
  validates with (no DTO classes).
- **Tests:** 42 api e2e tests against a real Postgres, plus unit tests for the shared schemas, the
  api and the web client — all run in GitHub Actions.

### How sign-in works

```
browser ──► Next.js (:3000) ──/api/*──► NestJS (:3001) ──► Postgres
              proxy.ts
```

- The browser only talks to the web app. `src/proxy.ts` forwards `/api/*` to the api, so cookies
  stay on one origin and the api needs no CORS.
- Signing in sets two httpOnly, SameSite=Lax cookies: a **15-minute access JWT** and an opaque
  **refresh token**. The database keeps only the refresh token's SHA-256.
- Each refresh **rotates** the refresh token. If an old one comes back later, it was copied, and
  the whole session (token family) is revoked. A 30-second grace window lets two tabs or
  prefetches refresh at the same moment without signing the user out.
- Page loads refresh an expiring access token inside `proxy.ts` (Server Components cannot set
  cookies). In the browser, a 401 triggers one refresh shared by every request that failed at the
  same time, then a retry.
- Sign-in is limited to 5 attempts a minute **per account**, so changing IPs or headers does not
  help someone guessing a password. Sign-up is limited to 5 a minute per client.
- In Docker the api has no published port: everything goes through the web app. The api ignores
  `X-Forwarded-For` unless `TRUST_PROXY_HOPS` says how many trusted proxies sit in front of it,
  because the header is something any client can send.
- Only a 401 from the refresh call signs the user out. A 429 or an outage keeps the session.

## API

| Method | Path                           | Notes                                  |
| ------ | ------------------------------ | -------------------------------------- |
| POST   | `/api/auth/register`, `/login` | sets the cookies; 5 tries a minute     |
| POST   | `/api/auth/refresh`            | rotates the refresh token              |
| POST   | `/api/auth/logout`             | ends this device's session             |
| GET    | `/api/auth/me`                 | the signed-in user                     |
| GET    | `/api/jobs?status=APPLIED`     | your jobs, most recently updated first |
| POST   | `/api/jobs`                    | add a job                              |
| GET    | `/api/jobs/:id`                |                                        |
| PATCH  | `/api/jobs/:id`                | `null` clears an optional field        |
| DELETE | `/api/jobs/:id`                |                                        |
| GET    | `/api/health`                  | public; 503 when the database is down  |

## Run it

Requirements: Node 24+, pnpm 12, Docker Desktop.

### Everything in Docker

```bash
docker compose up --build
```

- Web: http://localhost:3000
- API docs: http://localhost:3000/api/docs (the api itself is not published)
- Postgres: `localhost:5433` (user / password / db: `jobhunt`). Port 5433 avoids clashing with a
  Postgres already installed on 5432.

The api container applies pending migrations before it starts.

### Local development (hot reload)

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # then set JWT_ACCESS_SECRET
cp apps/web/.env.example apps/web/.env.local
docker compose up -d postgres               # only the database
pnpm --filter @jobhunt/api exec prisma migrate deploy
pnpm dev                                    # api on :3001, web on :3000
```

### Environment (api)

| Variable                      | Default | Meaning                                        |
| ----------------------------- | ------- | ---------------------------------------------- |
| `DATABASE_URL`                |         | required                                       |
| `JWT_ACCESS_SECRET`           |         | required, at least 32 characters               |
| `COOKIE_SECURE`               | `false` | `true` behind HTTPS                            |
| `ACCESS_TOKEN_TTL_SECONDS`    | `900`   |                                                |
| `REFRESH_TOKEN_TTL_DAYS`      | `7`     |                                                |
| `REFRESH_REUSE_GRACE_SECONDS` | `30`    | how long a just-rotated refresh token is valid |
| `TRUST_PROXY_HOPS`            | `0`     | trusted proxies that may set X-Forwarded-For   |
| `NODE_ENV`                    |         | `production` turns the OpenAPI docs off        |

The app refuses to start when a required variable is missing.

## Scripts (from the repo root)

| Command          | What it does                                                                 |
| ---------------- | ---------------------------------------------------------------------------- |
| `pnpm dev`       | Builds `shared`, generates the Prisma client, starts both apps               |
| `pnpm test`      | Unit tests                                                                   |
| `pnpm test:e2e`  | API e2e tests against `jobhunt_test` (needs `docker compose up -d postgres`) |
| `pnpm lint`      | oxlint (api) and ESLint (web)                                                |
| `pnpm typecheck` | `tsc` in every package                                                       |
| `pnpm build`     | Production builds                                                            |
| `pnpm format`    | Prettier                                                                     |

The e2e tests create and migrate `jobhunt_test` themselves, and refuse to run against any
database whose name does not end in `_test`.

## Layout

```
apps/
  api/        NestJS API (Prisma schema and migrations in apps/api/prisma)
  web/        Next.js web app (src/proxy.ts, src/lib/api for the fetch client)
packages/
  shared/     Zod schemas + types shared by api and web
docs/         implementation plans
docker-compose.yml
.github/workflows/ci.yml
```

## Roadmap

| #   | Milestone                                                                   |
| --- | --------------------------------------------------------------------------- |
| M0  | Monorepo, Docker Compose, health check, CI ✅                               |
| M1  | Auth (JWT + rotating refresh token), jobs CRUD, status board, OpenAPI ✅    |
| M2  | `LlmProvider` + Ollama, extract structured requirements from a job post     |
| M3  | Evidence facts, job ↔ profile matching, citation check against stored facts |
| M4  | Streaming chat over SSE                                                     |
| M5  | MCP server so Claude Code / Desktop can read jobs and facts                 |
| M6  | Playwright E2E, embeddings + pgvector (RAG), demo recording                 |
| M7  | Optional: a Claude API provider, compared with Ollama on real job posts     |

The app is meant to run locally; it is not deployed.

## Notes

- Job posts are pasted in by the user. The app does not scrape job boards.
- Tests never call a real model; the model layer is mocked.
