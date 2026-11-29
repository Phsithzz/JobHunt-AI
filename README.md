# JobHunt AI

A job-search assistant I'm building to learn how an LLM-backed web app works end to end.
Paste a job post, let a **local LLM (Ollama)** pull out what it actually asks for, and match it
against facts from your own projects. Every claim the AI makes must point at a fact you stored,
so it cannot invent experience you don't have.

> **Status: Milestone 0 (project skeleton).** The monorepo, database, API health check, web page
> and CI are in place. No AI features yet — they start in Milestone 2. See the [roadmap](#roadmap).

## Stack

| Part      | Tech                                                                     |
| --------- | ------------------------------------------------------------------------ |
| Web       | Next.js 16 (App Router, Cache Components), React 19, Tailwind CSS 4      |
| API       | NestJS 12, Prisma 7, PostgreSQL 17 + pgvector                            |
| Shared    | Zod 4 schemas in `packages/shared`, used by both apps                    |
| AI (soon) | Ollama on the local machine, behind an `LlmProvider` interface           |
| Tooling   | pnpm workspaces, Jest + Supertest, oxlint / ESLint, Prettier, Docker, CI |

## What works today

- `GET /health` on the API pings Postgres through Prisma and answers `{ status, db }`
  (200 when the database is up, 503 when it is down). The body shape is a Zod schema in
  `packages/shared`.
- The web home page fetches that endpoint on the server at request time and parses it with the
  same schema, so a change to the contract breaks the type check on both sides.
- Unit and e2e tests for the health check (the database is mocked), run in GitHub Actions together
  with format, lint, typecheck and build.

## Run it

Requirements: Node 24+, pnpm 12, Docker Desktop.

### Everything in Docker

```bash
docker compose up --build
```

- Web: http://localhost:3000
- API: http://localhost:3001/health
- Postgres: `localhost:5433` (user / password / db: `jobhunt`). Port 5433 avoids clashing with a
  Postgres already installed on 5432.

### Local development (hot reload)

```bash
pnpm install
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env.local
docker compose up -d postgres   # only the database
pnpm dev                        # api on :3001, web on :3000
```

## Scripts (from the repo root)

| Command          | What it does                                                   |
| ---------------- | -------------------------------------------------------------- |
| `pnpm dev`       | Builds `shared`, generates the Prisma client, starts both apps |
| `pnpm test`      | Unit tests                                                     |
| `pnpm test:e2e`  | API e2e tests (Supertest, database mocked)                     |
| `pnpm lint`      | oxlint (api) and ESLint (web)                                  |
| `pnpm typecheck` | `tsc` in every package                                         |
| `pnpm build`     | Production builds                                              |
| `pnpm format`    | Prettier                                                       |

## Layout

```
apps/
  api/        NestJS API (Prisma schema in apps/api/prisma)
  web/        Next.js web app
packages/
  shared/     Zod schemas + types shared by api and web
docker-compose.yml
.github/workflows/ci.yml
```

## Roadmap

| #   | Milestone                                                                   |
| --- | --------------------------------------------------------------------------- |
| M0  | Monorepo, Docker Compose, health check, CI ✅                               |
| M1  | Auth (JWT in httpOnly cookie), jobs CRUD, status board, Swagger             |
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
