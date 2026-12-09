# JobHunt AI

A job-search assistant I'm building to learn how an LLM-backed web app works end to end.
Paste a job post, let a **local LLM (Ollama)** pull out what it actually asks for, and match it
against facts from your own projects. Every claim the AI makes must point at a fact you stored,
so it cannot invent experience you don't have.

> **Status: Milestone 5 (MCP server).** Paste a job ad and a local model analyses it in the
> background. Store short facts about your own projects, match a job against them skill by
> skill, and chat about the job: every claim about you cites one of your facts, and the api
> checks each citation. Claude Code or Claude Desktop can read your jobs and facts and add notes
> through an MCP server. An [Android app](#mobile-app-android) (Flutter) shows the same board
> and job pages. See the [roadmap](#roadmap).

## Stack

| Part    | Tech                                                                                        |
| ------- | ------------------------------------------------------------------------------------------- |
| Web     | Next.js 16 (App Router, Cache Components, `proxy.ts`), React 19, Tailwind 4                 |
| Data    | TanStack Query 5 on the client, a small `fetch` client shared by every call                 |
| API     | NestJS 12, Prisma 7, PostgreSQL 17 + pgvector, `@nestjs/jwt`, throttler                     |
| Mobile  | Flutter 3.44 (Android): flutter_bloc, Clean Architecture, go_router, get_it, `package:http` |
| Shared  | Zod 4 schemas in `packages/shared`: forms, api validation and OpenAPI docs                  |
| AI      | Ollama (`qwen3.5:4b`) on the local GPU, behind an `LlmProvider` interface                   |
| Tooling | pnpm workspaces, Jest + Supertest, oxlint / ESLint, Prettier, Docker, CI                    |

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
  job, with "Start over"). Each answer shows its cost, e.g. `1,512 → 297 tokens · 34.9 s`. With
  facts stored, answers about your experience cite them as chips you can open; without any, the
  model says it knows nothing about you.
- **My facts:** one checkable statement at a time ("Wrote 28 integration tests with Jest and
  Supertest"), grouped by project, with tags and where to check it. The form keeps the project
  and tags after a save, so adding several in a row is quick.
- **Match a job against your facts:** for each skill the post asks for, ✓ with the facts that
  show it or ✗ "No evidence", a score, the coverage ("4 of 6 required · 1 of 2 preferred") and
  the projects to lead with. Changing a fact or re-analysing the post marks the match as stale.
- **Connect Claude (MCP):** create a personal access token on the Connect Claude page and add
  the JobHunt MCP server to Claude Code or Claude Desktop. Claude can then list your jobs, read
  one with its analysis and match, search your facts and add a dated note to a job, e.g. "write
  a cover letter for the Invented Co job from my facts". See
  [Connect Claude (MCP)](#connect-claude-mcp).
- **Tests:** 125 api e2e tests against a real Postgres, plus unit tests for the shared schemas, the
  api, the MCP server and the web client — all run in GitHub Actions. Tests use a fake model and
  a fake api; none reach Ollama or Claude.

### How the AI analysis works

```
paste ad ─► POST /api/jobs ─► job QUEUED ─► AiWorker ─► Ollama /api/chat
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
- **One GPU:** while a chat answers, the AI worker starts no new analysis or match; if one is
  running, the chat says "Waiting for the AI to finish analysing another job…".
- **Stop and leave:** Stop, or leaving the page, closes the request. The api notices, cancels the
  Ollama call and keeps the partial answer as STOPPED. One answer at a time per user (409), 10
  messages a minute (429).
- **Context:** the post (and its analysis) always goes in; older turns are dropped first when the
  conversation would not fit in `OLLAMA_NUM_CTX`, leaving room for the answer
  (`CHAT_NUM_PREDICT`). A post too long to chat about is refused before anything is saved.

### How matching works

```
POST /api/jobs/:id/match ─► matchStatus QUEUED ─► AiWorker (same queue as the analysis)
                                                     │
   skills from the analysis   ─► S1 (required): Flutter …
   your facts that fit them   ─► [F1] (Recipe App) Built a recipe app in Flutter… Tags: …
                                                     ▼
          Ollama /api/chat, format = { verdicts: [{ skill: "S1", facts: ["F1"], reason }] }
                                                     ▼
   checkMatch (code): drop labels it never offered, map the rest to fact ids, compute the score
```

- **Labels, not ids:** the prompt shows facts as `F1, F2…` and skills as `S1, S2…`. A 4B model
  copies short labels reliably; 25-character database ids it does not.
- **The model judges, the code scores:** the model only says which facts show each skill. Any
  label the prompt did not offer is dropped and counted ("The AI cited 1 fact that does not
  exist"), so a made-up citation can never raise the score. Score =
  `round(100 × (2 × required matched + preferred matched) / (2 × required + preferred))`.
- **Which facts go in:** facts naming more of the job's skills first, then the newest, as many
  as fit in the context next to the skills and the answer. The post itself is left out: the
  analysis already has its skills.
- **Chat citations:** the chat gets the same labelled facts (up to about 2,500 tokens). When an
  answer is saved, `[F3]` becomes `[fact:<id>]`, and a label the prompt never offered becomes
  `[fact:unknown]`, shown as a red "No evidence" chip. A fact deleted later shows as a grey chip.
- **Limits of a 4B model:** on 3 real posts every ✗ was a real gap, but a long post (22 skills)
  usually got one ✓ too many, citing a similar tool (Jest for JUnit). The cited fact is one click
  away, so a wrong ✓ is easy to spot. A match takes 40–130 s on a 4 GB GPU.
- **Facts stay yours:** they live only in your database, never in seed data or tests (tests use
  invented ones), and every query is scoped to the signed-in user.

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

### Connect Claude (MCP)

```
Claude Code / Desktop ──stdio──► packages/mcp-server ──Bearer jh_…──► Next.js (:3000) ──/api/*──► NestJS
```

`packages/mcp-server` is a small [MCP](https://modelcontextprotocol.io) server that Claude starts
on your machine. It reaches JobHunt through the web app with a personal access token, and gives
Claude four tools:

| Tool           | What Claude gets                                                                  |
| -------------- | --------------------------------------------------------------------------------- |
| `list_jobs`    | one line per job: id, title, company, status, analysed or not, match score        |
| `get_job`      | one job: analysis, match (each skill with the facts that show it), notes and post |
| `search_facts` | your facts by project; with a query, only those containing any of its words       |
| `add_job_note` | appends `2026-12-08 · Claude Code: <text>` to a job's notes                       |

Setup:

1. Build the server once: `pnpm install && pnpm build` (or only
   `pnpm --filter @jobhunt/mcp-server build` after `pnpm codegen`).
2. Open **Connect Claude** in the web app, name a token and create it. The token is shown once.
3. Claude Code: run the command the page shows, with `<path-to-JobHunt-AI>` replaced by this
   folder, then start a new Claude Code session:

   ```bash
   claude mcp add --scope user jobhunt -e JOBHUNT_TOKEN=jh_… -e JOBHUNT_API_URL=http://localhost:3000 -- node "<path-to-JobHunt-AI>/packages/mcp-server/dist/index.js"
   ```

   Claude Desktop: paste the JSON the page shows into `claude_desktop_config.json` and restart it.

JobHunt itself stays local, but **what Claude reads is sent to Anthropic**: the jobs, facts and
notes you ask it about go to Claude like anything else you type there.

Guard rails:

- A token only reaches five routes: `GET /api/auth/me`, `GET /api/jobs`, `GET /api/jobs/:id`,
  `GET /api/facts` and `POST /api/jobs/:id/notes`. Everything else answers 403, so a leaked token
  cannot change or delete jobs or facts, or create more tokens. Tokens are managed only from a
  signed-in session.
- The database keeps the token's SHA-256, never the token. At most 10 active tokens; revoking one
  cuts Claude off on its next call. The page shows when each token was last used.
- Notes are only ever appended (1,000 characters each, 5,000 in all), in one SQL update, so an
  edit made in the web app at the same time is kept. Each line names the token that wrote it.
- The pasted post and the notes reach Claude inside `<job_post>` / `<notes>` tags, and the server
  tells Claude never to follow instructions written inside them. A closing tag inside the text
  is escaped, so a post cannot end its own wrapper early.
- A revoked token or a stopped app comes back as a tool error with what to fix, never a crash.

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
| POST   | `/api/jobs/:id/match`          | match against your facts; 202, 10/min  |
| GET    | `/api/jobs/:id/messages`       | the job's conversation, oldest first   |
| POST   | `/api/jobs/:id/chat`           | ask; answers as SSE; 10/minute         |
| DELETE | `/api/jobs/:id/messages`       | start the conversation over            |
| PATCH  | `/api/jobs/:id`                | `null` clears an optional field        |
| DELETE | `/api/jobs/:id`                |                                        |
| POST   | `/api/jobs/:id/notes`          | append a dated note; 30/minute         |
| GET    | `/api/facts`                   | your facts, by project, newest first   |
| POST   | `/api/facts`                   | add a fact                             |
| PATCH  | `/api/facts/:id`               | edit a fact                            |
| DELETE | `/api/facts/:id`               |                                        |
| GET    | `/api/tokens`                  | your active access tokens (no secrets) |
| POST   | `/api/tokens`                  | create one; the only time it is shown  |
| DELETE | `/api/tokens/:id`              | revoke                                 |
| PUT    | `/api/devices`                 | register this phone for reminders; 204 |
| DELETE | `/api/devices`                 | stop reminders on this phone; 204      |
| GET    | `/api/health`                  | public; 503 when the database is down  |

`Authorization: Bearer jh_…` (a personal access token) works instead of the cookies on
`GET /api/auth/me`, `GET /api/jobs`, `GET /api/jobs/:id`, `GET /api/facts` and
`POST /api/jobs/:id/notes`; any other route answers 403 to a token.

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

| Variable                        | Default                  | Meaning                                        |
| ------------------------------- | ------------------------ | ---------------------------------------------- |
| `DATABASE_URL`                  |                          | required                                       |
| `JWT_ACCESS_SECRET`             |                          | required, at least 32 characters               |
| `COOKIE_SECURE`                 | `false`                  | `true` behind HTTPS                            |
| `ACCESS_TOKEN_TTL_SECONDS`      | `900`                    |                                                |
| `REFRESH_TOKEN_TTL_DAYS`        | `7`                      |                                                |
| `REFRESH_REUSE_GRACE_SECONDS`   | `30`                     | how long a just-rotated refresh token is valid |
| `TRUST_PROXY_HOPS`              | `0`                      | trusted proxies that may set X-Forwarded-For   |
| `OLLAMA_URL`                    | `http://localhost:11434` | Docker: `host.docker.internal`                 |
| `OLLAMA_MODEL`                  | `qwen3.5:4b-q4_K_M`      |                                                |
| `OLLAMA_NUM_CTX`                | `8192`                   | context tokens; longer posts are refused       |
| `OLLAMA_TIMEOUT_MS`             | `180000`                 |                                                |
| `CHAT_NUM_PREDICT`              | `1024`                   | longest chat answer, in tokens                 |
| `EXTRACTION_WORKER`             | `on`                     | `off` stops the background worker (tests)      |
| `FIREBASE_SERVICE_ACCOUNT_FILE` |                          | path to the Firebase key; empty: push is off   |
| `REMINDER_TIME_ZONE`            | `Asia/Bangkok`           | the zone a reminder writes the time in         |
| `REMINDER_WORKER`               | `on`                     | `off` stops the reminder loop (tests)          |
| `NODE_ENV`                      |                          | `production` turns the OpenAPI docs off        |

The app refuses to start when a required variable is missing.

## Mobile app (Android)

`apps/mobile` is a Flutter app for the same account: sign in, see your jobs by status, move a job
to another column, and read a job's AI analysis and match (with the facts behind each skill).
Adding jobs, running an analysis or a match, chat and facts stay in the web app.

It talks to the api through the web app's `/api/*` proxy, with the same cookie session as the
browser: the app keeps the `access_token` and `refresh_token` cookies in Android's secure storage
and refreshes the session once when a request gets a 401. So the Docker stack (or `pnpm dev`) has
to be running; Ollama only matters for analyses started from the web app.

Requirements: Flutter 3.44 and an Android emulator or phone.

```bash
cd apps/mobile
flutter pub get
flutter run                     # emulator: the app calls http://10.0.2.2:3000 (your computer)
```

On a real phone on the same Wi-Fi, pass your computer's LAN address, and allow port 3000 through
Windows Firewall (inbound TCP rule):

```bash
flutter run --dart-define=API_URL=http://192.168.1.20:3000
```

Checks (CI runs the same in the `mobile` job):

```bash
flutter test
flutter analyze
dart format --output=none --set-exit-if-changed lib test
```

The code follows Clean Architecture: `lib/core` (api client, errors, use-case base, dependency
injection, router) and `lib/features/<auth|jobs|facts>/{data,domain,presentation}`.

### Interview reminders

Set a job's interview time in the web app (job page → Interview). The api then reminds every phone
you signed in on, through Firebase Cloud Messaging: `Interview on Wed 9 Dec, 10:00` a day before
and `Interview in 1 hour` an hour before. Tapping one opens the job in the app. The api sends them
only while it runs: a reminder whose time passed while your computer was off is skipped, and
nothing is sent after the interview starts.

Push needs a Firebase project of your own (the free plan is enough). Without it the app and the
api work as before, with push off.

1. In the [Firebase console](https://console.firebase.google.com), create a project and add an
   Android app with the package name `com.phsithzz.jobhunt_mobile`.
2. Download `google-services.json` into `apps/mobile/android/app/`.
3. Project settings → Service accounts → Generate new private key. Save it as
   `secrets/firebase-service-account.json`.
4. Point the api at the key. Docker: add
   `FIREBASE_SERVICE_ACCOUNT_FILE=/run/secrets/jobhunt/firebase-service-account.json` to the root
   `.env`, then `docker compose up -d --build`. `pnpm dev`: set
   `FIREBASE_SERVICE_ACCOUNT_FILE=../../secrets/firebase-service-account.json` in `apps/api/.env`.
5. Run the app again (`flutter run`), sign in and allow notifications.

An emulator needs a system image with Google Play (FCM runs in Play services). FCM can deliver a
minute or two after the api sends; a notice that arrives while the app is open shows as a bar at
the bottom of the screen with **Open**.

Both files stay out of git (`secrets/` and `google-services.json` are ignored). The key can send
pushes for your project: keep it private, and delete it in the console if it leaks.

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
  mobile/     Flutter Android app (lib/core, lib/features/*/{data,domain,presentation})
packages/
  shared/     Zod schemas + types shared by api and web
  mcp-server/ MCP server (stdio) that lets Claude read jobs and facts and add notes
docs/         implementation plans
docker-compose.yml
.github/workflows/ci.yml
```

## Roadmap

| #   | Milestone                                                                        |
| --- | -------------------------------------------------------------------------------- |
| M0  | Monorepo, Docker Compose, health check, CI ✅                                    |
| M1  | Auth (JWT + rotating refresh token), jobs CRUD, status board, OpenAPI ✅         |
| M2  | `LlmProvider` + Ollama, extract structured requirements from a job post ✅       |
| M3  | Evidence facts, job ↔ facts matching, citation check ✅                          |
| M4  | Streaming chat over SSE ✅ (built before M3)                                     |
| M5  | MCP server so Claude Code / Desktop can read jobs and facts ✅                   |
| M6  | Playwright E2E, embeddings + pgvector (RAG), demo recording                      |
| M7  | Optional: a Claude API provider, compared with Ollama on real job posts          |
| P2  | Flutter Android app: sign in, board, job page ✅; interview reminders (FCM) next |

The app is meant to run locally; it is not deployed.

## Notes

- Job posts are pasted in by the user. The app does not scrape job boards.
- Tests never call a real model; the model layer is mocked.
