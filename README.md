# JobHunt AI

A job-search assistant I'm building to learn how an LLM-backed web app works end to end.
Paste a job post, let a **local LLM (Ollama)** pull out what it actually asks for, and match it
against facts from your own projects. Every claim the AI makes must point at a fact you stored,
so it cannot invent experience you don't have.

> **Status: Milestone 4 (chat about a job).** Paste a job ad and a local model analyses it in the
> background: skills, experience, salary, location and work mode, and it fills in the title and
> company for you. Then ask about the job in a chat that streams the answer as the model writes
> it. Matching against your projects comes next (M3). See the [roadmap](#roadmap).

## Stack

| Part    | Tech                                                                        |
| ------- | --------------------------------------------------------------------------- |
| Web     | Next.js 16 (App Router, Cache Components, `proxy.ts`), React 19, Tailwind 4 |
| Data    | TanStack Query 5 on the client, a small `fetch` client shared by every call |
| API     | NestJS 12, Prisma 7, PostgreSQL 17 + pgvector, `@nestjs/jwt`, throttler     |
| Shared  | Zod 4 schemas in `packages/shared`: forms, api validation and OpenAPI docs  |
| AI      | Ollama (`qwen3.5:4b`) on the local GPU, behind an `LlmProvider` interface   |
| Tooling | pnpm workspaces, Jest + Supertest, oxlint / ESLint, Prettier, Docker, CI    |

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
- **AI analysis of a pasted post:** save a job with just the ad text. A background worker sends
  it to Ollama with the extraction schema as the output `format`, validates the answer with Zod,
  and stores it. The card fills in its title, company and salary (only fields that are still
  empty, so nothing you typed is overwritten). The job page shows required and preferred
  skills, experience, salary, location and work mode, with Re-analyse and a notice when the post
  changed afterwards. Every model call is logged with tokens and time.
- **Chat about a job:** ask what the job needs, how to prepare or what to ask in the interview.
  The answer streams in word by word, can be stopped, and is saved with the conversation (one per
  job, with "Start over"). Each answer shows its cost, e.g. `1,512 → 297 tokens · 34.9 s`. The
  model knows the post and its analysis, but nothing about you yet, and says so.
- **Tests:** 83 api e2e tests against a real Postgres, plus unit tests for the shared schemas, the
  api and the web client — all run in GitHub Actions. Tests use a fake model; none reach Ollama.

### How the AI analysis works

```
paste ad ─► POST /api/jobs ─► job QUEUED ─► ExtractionWorker ─► Ollama /api/chat
                                  ▲            (one at a time)   format = JSON schema
web polls every 2.5 s ────────────┘                 │
                                                    ▼
                         Zod check ─► DONE (fill empty fields) or FAILED (+ message)
```

- **Why a queue, not one long request:** a 4B model on a 4 GB GPU takes 20–40 s per post, which
  is longer than the web proxy waits (30 s). The api answers `202` at once and the page polls,
  so closing the tab loses nothing, and the GPU handles one post at a time.
- **Model choice:** `qwen3.5:4b` and `qwen3.5:2b` were compared on 8 posts (3 real ads). The 2b
  is 4–5× faster but mixed up skills on a long, noisy real ad; the 4b scored 8.9/9.
- **Guard rails:** the ad goes in the user message only, never in the instructions. Output that
  does not fit the schema is rejected, and a post that fills the model's context is refused
  instead of half-read. Re-analysing is limited to 10 a minute per user.
- **Measuring:** `pnpm --filter @jobhunt/api eval:extract` scores the model on sample posts (put
  your own in the gitignored `apps/api/eval/private/`). Latest run: 8/8 valid, 8.93/9.

### How the chat streams

```
textarea ─► POST /api/jobs/:id/chat ─► save question + empty answer ─► Ollama /api/chat
              (fetch, not EventSource:                                   stream: true (NDJSON)
               it has to POST)                                                 │
browser ◄── text/event-stream: started, waiting?, delta…, done | error ◄───────┘
              (through proxy.ts)        answer saved DONE / STOPPED / FAILED + its LlmCall
```

- **Server-Sent Events over a POST:** one request asks and streams the answer back as
  `event: delta` frames. The browser reads it with `fetch` and a small parser (`parseSse`), which
  also keeps a Thai letter whole when its three bytes arrive in two network chunks.
- **Through the web proxy:** `proxy.ts` pipes the stream as it comes. A `: ping` every 10 s keeps
  it under the proxy's 30 s idle limit while the model is busy.
- **One GPU:** while a chat answers, the analysis worker starts no new job; if one is already
  running, the chat says "Waiting for the AI to finish analysing another job…".
- **Stop and leave:** Stop, or leaving the page, closes the request. The api notices, cancels the
  Ollama call and keeps the partial answer as STOPPED. One answer at a time per user (409), 10
  messages a minute (429).
- **Context:** the post (and its analysis) always goes in; older turns are dropped first when the
  conversation would not fit in `OLLAMA_NUM_CTX`, leaving room for the answer
  (`CHAT_NUM_PREDICT`). A post too long to chat about is refused before anything is saved.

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
| POST   | `/api/jobs`                    | add a job; with ad text it is queued   |
| POST   | `/api/jobs/:id/extract`        | (re-)analyse the post; 202, 10/minute  |
| GET    | `/api/jobs/:id`                |                                        |
| GET    | `/api/jobs/:id/messages`       | the job's conversation, oldest first   |
| POST   | `/api/jobs/:id/chat`           | ask; answers as SSE; 10/minute         |
| DELETE | `/api/jobs/:id/messages`       | start the conversation over            |
| PATCH  | `/api/jobs/:id`                | `null` clears an optional field        |
| DELETE | `/api/jobs/:id`                |                                        |
| GET    | `/api/health`                  | public; 503 when the database is down  |

## Run it

Requirements: Node 24+, pnpm 12, Docker Desktop, and [Ollama](https://ollama.com) running on the
host with the model pulled: `ollama pull qwen3.5:4b-q4_K_M` (about 3.3 GB). Without Ollama the
app still works; analyses fail with a clear message and can be retried.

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

| Variable                      | Default                  | Meaning                                        |
| ----------------------------- | ------------------------ | ---------------------------------------------- |
| `DATABASE_URL`                |                          | required                                       |
| `JWT_ACCESS_SECRET`           |                          | required, at least 32 characters               |
| `COOKIE_SECURE`               | `false`                  | `true` behind HTTPS                            |
| `ACCESS_TOKEN_TTL_SECONDS`    | `900`                    |                                                |
| `REFRESH_TOKEN_TTL_DAYS`      | `7`                      |                                                |
| `REFRESH_REUSE_GRACE_SECONDS` | `30`                     | how long a just-rotated refresh token is valid |
| `TRUST_PROXY_HOPS`            | `0`                      | trusted proxies that may set X-Forwarded-For   |
| `OLLAMA_URL`                  | `http://localhost:11434` | Docker: `host.docker.internal`                 |
| `OLLAMA_MODEL`                | `qwen3.5:4b-q4_K_M`      |                                                |
| `OLLAMA_NUM_CTX`              | `8192`                   | context tokens; longer posts are refused       |
| `OLLAMA_TIMEOUT_MS`           | `180000`                 |                                                |
| `CHAT_NUM_PREDICT`            | `1024`                   | longest chat answer, in tokens                 |
| `EXTRACTION_WORKER`           | `on`                     | `off` stops the background worker (tests)      |
| `NODE_ENV`                    |                          | `production` turns the OpenAPI docs off        |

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
| M2  | `LlmProvider` + Ollama, extract structured requirements from a job post ✅  |
| M3  | Evidence facts, job ↔ profile matching, citation check against stored facts |
| M4  | Streaming chat over SSE ✅ (built before M3)                                |
| M5  | MCP server so Claude Code / Desktop can read jobs and facts                 |
| M6  | Playwright E2E, embeddings + pgvector (RAG), demo recording                 |
| M7  | Optional: a Claude API provider, compared with Ollama on real job posts     |

The app is meant to run locally; it is not deployed.

## Notes

- Job posts are pasted in by the user. The app does not scrape job boards.
- Tests never call a real model; the model layer is mocked.
