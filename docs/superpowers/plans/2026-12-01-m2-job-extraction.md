# M2: Background Job-Post Extraction — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A pasted job ad is analysed in the background by a local LLM (Ollama, `qwen3.5:4b-q4_K_M`). The structured result is stored and shown, and it fills only the job's empty fields.

**Architecture:** `POST /api/jobs` (with ad text) and `POST /api/jobs/:id/extract` put the job in a Postgres-backed queue (`extractionStatus`). An in-process `ExtractionWorker` claims one job at a time, calls `LlmProvider.extractJob()` (the `OllamaProvider` sends Ollama's JSON-schema `format`), validates the result with the shared Zod schema, and stores it with an `LlmCall` log row. The web app polls with TanStack Query while a job is queued or running.

**Tech Stack:** NestJS 12, Prisma 7.10.1, Zod 4.6, Ollama 0.40 (`/api/chat`), Next.js 16 + TanStack Query 5, Jest + Supertest.

**Spec:** `docs/superpowers/specs/2026-12-01-m2-job-extraction-design.md`

## Global Constraints

- Branch `feat/m2-extraction`. One commit per task, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push without asking. Keep the branch after merging.
- Model default `qwen3.5:4b-q4_K_M`. Every Ollama chat call sends `think: false`, `options.temperature: 0` and `options.num_ctx` from `OLLAMA_NUM_CTX` (default `8192`).
- The JSON schema sent as `format` never contains the `±9007199254740991` integer bounds.
- The ad text only ever goes in a **user** message, between `<<<` and `>>>`. It is never placed in the system prompt.
- AI output is stored only after `jobExtractionSchema` parses it. Otherwise the job is `FAILED`.
- AI values fill only fields that are `null` at the moment the result is saved. They never overwrite a user value.
- Tests never call Ollama. E2e runs with `EXTRACTION_WORKER=off` and a fake `LLM_PROVIDER`.
- Every Prisma read and write of a job is scoped by `userId`, except the worker, which works by job id.
- These user-facing messages are copied exactly:
  - `The AI service is not reachable. Is Ollama running?`
  - `The AI model is not installed (is drive D connected?)`
  - `The AI took too long. Try again.`
  - `The AI returned data in an unexpected shape. Try again.`
  - `The post is too long for the AI to read in full. Trim it to the job details and try again.`
  - `Paste the job post, or fill in the title and company`

## Review Focus

1. **A post longer than the model's context.** Ollama silently drops the start of the prompt, which is where title and company are. Expected: `FAILED` with the "too long" message, not a wrong result. Pinned in Task 3 (`throws LlmInputTooLongError when the prompt filled the context`).
2. **The user types a title while the analysis runs.** Expected: the typed title is kept. Pinned in Task 4 (`keeps a title typed while the analysis ran`).
3. **Salary values the job fields cannot hold** (fractional, negative, above 10,000,000, or min greater than max). Expected: the job fields stay empty and the values remain only in the extraction. Pinned in Task 4 (`does not fill salary values the job cannot hold`).
4. **The model returns empty strings** for title or company. Expected: treated as missing, never written as `''`. Pinned in Task 4 (`treats blank strings from the model as missing`).
5. **Ollama is stopped while several jobs are queued.** Expected: each fails with the "not reachable" message, and "Try again" works once Ollama is back. Pinned in Task 5 (`queued jobs fail with a clear message when Ollama is down, and can be retried`).

---

### Task 1: Shared extraction schema and job schema changes

**Files:**

- Create: `packages/shared/src/extraction.ts`, `packages/shared/src/extraction.test.ts`
- Modify: `packages/shared/src/jobs.ts`, `packages/shared/src/jobs.test.ts`, `packages/shared/src/index.ts`

**Interfaces:**

- Produces:
  - `jobExtractionSchema` (fields exactly as in the spec; `currency` is `z.string().regex(/^[A-Z]{3}$/).nullable()`), type `JobExtraction`
  - `EXTRACTION_STATUSES = ['NONE','QUEUED','RUNNING','DONE','FAILED'] as const`, `extractionStatusSchema`, type `ExtractionStatus`
  - `MIN_POST_CHARS = 50`
  - `createJobSchema`: `title` and `company` optional. Refinement: (title and company both present) **or** `rawText.trim().length >= MIN_POST_CHARS`; otherwise an issue on path `['rawText']` with `Paste the job post, or fill in the title and company`. The salary refinement stays.
  - `updateJobSchema`: `title` and `company` accept `null`.
  - `jobSchema`: `title` and `company` become `z.string().nullable()`. Adds `extractionStatus`, `extraction: jobExtractionSchema.nullable()`, `extractionError: z.string().nullable()`, `extractedAt: z.iso.datetime().nullable()`, `extractionStale: z.boolean()`.

- [ ] **Step 1: Write failing tests**
  - `extraction.test.ts`:
    - `accepts the shape the bake-off produced`: a full valid object parses
    - `rejects a currency that is not a 3-letter code`: `'บาท'` and `'usd'` fail
    - `EXTRACTION_STATUSES lists the five states in order`
  - `jobs.test.ts`, added:
    - `createJobSchema accepts a pasted post without title or company` (`rawText` of 60 chars)
    - `createJobSchema rejects neither post nor title/company` (issue path `['rawText']`, message exact)
    - `createJobSchema rejects a 49-character post with no title`
    - `createJobSchema still accepts title and company without a post`
    - `updateJobSchema accepts title: null`
    - `jobSchema accepts a job with a null title and a DONE extraction`
- [ ] **Step 2:** `pnpm --filter @jobhunt/shared test` → FAIL
- [ ] **Step 3:** Implement. Build `createJobSchema` from a base object and add each `.refine` separately, as in M1.
- [ ] **Step 4:** → PASS. Then `pnpm --filter @jobhunt/shared build`.
- [ ] **Step 5:** Commit `feat(shared): job extraction schema; title and company optional when a post is pasted`

---

### Task 2: Database, env, mapper and the job service for paste-only jobs

**Files:**

- Modify: `apps/api/prisma/schema.prisma` (+ migration `m2_extraction`), `apps/api/src/config/env.ts`, `apps/api/src/config/env.spec.ts`, `apps/api/src/jobs/job.mapper.ts`, `apps/api/src/jobs/jobs.service.ts`, `apps/api/test/jobs.e2e-spec.ts`, `apps/api/test/support/setup-env.ts` (`EXTRACTION_WORKER=off`), `apps/api/.env.example`
- Create: `apps/api/src/jobs/job.mapper.spec.ts`

**Interfaces:**

- Consumes: Task 1 schemas.
- Produces:
  - Prisma:
    - `enum ExtractionStatus { NONE QUEUED RUNNING DONE FAILED }`
    - `Job` gains: `title String?`, `company String?`, `extractionStatus @default(NONE)`, `extraction Json?`, `extractionError String?`, `extractedAt DateTime?`, `extractedTextHash String?`, `extractionQueuedAt DateTime?`, `@@index([extractionStatus, extractionQueuedAt])`
    - `model LlmCall { id cuid, userId → User Cascade, jobId String? → Job SetNull, purpose String, model String, promptTokens Int?, outputTokens Int?, durationMs Int, outcome String, error String?, createdAt }`, with back-relations on `User` and `Job`
  - Env: `OLLAMA_URL` (url, default `http://localhost:11434`), `OLLAMA_MODEL` (default `qwen3.5:4b-q4_K_M`), `OLLAMA_NUM_CTX` (int ≥ 2048, default 8192), `OLLAMA_TIMEOUT_MS` (int, default 180000), `EXTRACTION_WORKER` (`'on'|'off'`, default `'on'`)
  - `hashPostText(text: string): string`: SHA-256 hex of `text`, in `job.mapper.ts`
  - `toJobDto(job)` adds the new fields:
    - `extractionStale` is `true` when status is `DONE` and `hashPostText(rawText) !== extractedTextHash`, **or** when the stored extraction fails `jobExtractionSchema.safeParse` (then `extraction` is `null`)
  - `JobsService.create`: when `rawText.trim()` is not empty, also sets `extractionStatus: 'QUEUED'` and `extractionQueuedAt: now`. The worker wake-up is wired in Task 5.
  - `JobsService.update`: if the merged result would have a null `title` or `company` and an empty `rawText`, throws `BadRequestException(['rawText: Paste the job post, or fill in the title and company'])`.

- [ ] **Step 1: Write failing tests**
  - `env.spec.ts`: the defaults include the five new values; `EXTRACTION_WORKER: 'maybe'` throws.
  - `job.mapper.spec.ts` (plain row objects, no DB):
    - `marks a DONE extraction stale after the post text changed`
    - `is not stale when the text is unchanged`
    - `returns extraction null and stale true for a stored value that no longer fits the schema`
    - `NONE and FAILED jobs are never stale`
  - `jobs.e2e-spec.ts`, added:
    - `creates a job from a pasted post alone, queued for analysis`: `title` and `company` are `null`, `extractionStatus` is `'QUEUED'`
    - `a job created without a post is not queued` (`'NONE'`)
    - `rejects a post shorter than 50 characters with no title` (400; a message contains `rawText`)
    - `PATCH cannot clear the title of a job without a post` (400)
    - `PATCH can clear the title when the job has a post` (200, `title: null`)
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test` and `test:e2e` → FAIL
- [ ] **Step 3:** Implement: edit the schema, then `pnpm --filter @jobhunt/api exec prisma migrate dev --name m2_extraction` (Postgres must be up). Then the env, mapper and service changes. Make the web compile against the nullable title: on the board card and detail heading, show `title ?? 'Untitled job'` (Task 6 replaces this).
- [ ] **Step 4:** → PASS. `pnpm typecheck` and `pnpm lint` are green.
- [ ] **Step 5:** Commit `feat(api): extraction fields, LlmCall log and paste-only jobs`

---

### Task 3: LLM layer — provider interface, Ollama provider, errors

**Files:**

- Create in `apps/api/src/llm/`: `llm-provider.ts`, `llm-errors.ts`, `ollama-format.ts`, `ollama-format.spec.ts`, `extraction-prompt.ts`, `ollama.provider.ts`, `ollama.provider.spec.ts`, `llm.module.ts`

**Interfaces:**

- Consumes: Task 1 `jobExtractionSchema`; Task 2 env.
- Produces:
  - `LLM_PROVIDER` (injection token)
  - `interface LlmUsage { model: string; promptTokens: number | null; outputTokens: number | null; durationMs: number }`
  - `interface LlmProvider { extractJob(text: string): Promise<{ data: JobExtraction; usage: LlmUsage }> }`
  - Errors, all extending `LlmError`, each with `readonly outcome` and `readonly userMessage` (the exact strings from Global Constraints):

    | Class                                            | `outcome`          |
    | ------------------------------------------------ | ------------------ |
    | `LlmUnavailableError`                            | `'unavailable'`    |
    | `LlmModelMissingError`                           | `'unavailable'`    |
    | `LlmTimeoutError`                                | `'timeout'`        |
    | `LlmInvalidOutputError` (also has `raw: string`) | `'invalid-output'` |
    | `LlmInputTooLongError`                           | `'too-long'`       |

  - `toOllamaFormat(schema: z.ZodType): Record<string, unknown>`: `z.toJSONSchema`, without `$schema` and without the ±MAX_SAFE_INTEGER bounds, at any depth
  - `EXTRACTION_SYSTEM_PROMPT(schemaJson: string): string`: the bake-off v2 rules, word for word, and the schema; `extractionUserMessage(text): string`, which returns `` `Job advertisement:\n<<<\n${text}\n>>>` ``
  - `OllamaProvider implements LlmProvider`. Its constructor takes `{ url, model, numCtx, timeoutMs, fetchImpl?: typeof fetch }`. `LlmModule` provides `LLM_PROVIDER` with a factory from `ConfigService` and exports it.
  - Response handling:
    - HTTP 404 or a body containing "not found" → `LlmModelMissingError`
    - other non-2xx, or `fetch` rejecting (not because of the timeout) → `LlmUnavailableError`
    - timeout signal → `LlmTimeoutError`
    - `prompt_eval_count >= numCtx - 512` → `LlmInputTooLongError` (checked before parsing)
    - `message.content` not JSON, or failing the schema → `LlmInvalidOutputError`
    - `usage` comes from `prompt_eval_count`, `eval_count` and `total_duration / 1e6`

- [ ] **Step 1: Write failing tests**
  - `ollama-format.spec.ts`:
    - `removes $schema and the safe-integer bounds at every depth`
    - `keeps other constraints such as the currency pattern`
  - `ollama.provider.spec.ts` (mock `fetchImpl`):
    - `sends think false, temperature 0, num_ctx and the schema as format`
    - `puts the ad text only in the user message`: the system message does not contain a unique marker taken from the ad
    - `returns parsed data and usage on success`
    - `throws LlmModelMissingError on 404`
    - `throws LlmUnavailableError when fetch rejects`
    - `throws LlmTimeoutError when the request times out` (`timeoutMs: 20`, a fetch that never resolves but honours the signal)
    - `throws LlmInvalidOutputError for non-JSON content`
    - `throws LlmInvalidOutputError when the JSON does not match the schema`
    - `throws LlmInputTooLongError when the prompt filled the context` (`prompt_eval_count: 7800`, `numCtx: 8192`)
    - `every error carries its user message`
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** Commit `feat(api): LlmProvider with an Ollama implementation using JSON-schema output`

---

### Task 4: Extraction worker — claim, apply, fail, recover

**Files:**

- Create in `apps/api/src/jobs/extraction/`: `apply-extraction.ts`, `apply-extraction.spec.ts`, `extraction.worker.ts`, `extraction.module.ts`
- Create: `apps/api/test/extraction.e2e-spec.ts`
- Modify: `apps/api/src/jobs/jobs.module.ts`, `apps/api/test/support/test-app.ts` (option `llm?: LlmProvider`, which overrides `LLM_PROVIDER`; also export `fakeLlm(…)`, below)

**Interfaces:**

- Consumes: Task 2 Prisma models and `hashPostText`; Task 3 `LLM_PROVIDER` and the errors.
- Produces:
  - `fillableFields(job: { title; company; salaryMin; salaryMax }, data: JobExtraction): Partial<{ title; company; salaryMin; salaryMax }>` (pure). It returns only the job fields that are null and that the model gave usable values for:
    - blank strings count as missing
    - salary is filled only when both job values are null, the currency is `THB`, the period is `month`, both values are integers in 0–10,000,000, and min ≤ max
  - `ExtractionWorker`:
    - `onApplicationBootstrap()`: runs `RUNNING → QUEUED` for every job. When `EXTRACTION_WORKER=on` it starts a loop that wakes on `notify()` or every 5 s.
    - `onApplicationShutdown()`: stops the loop.
    - `notify(): void`
    - `runOnce(): Promise<boolean>` — false when nothing is queued. It:
      1. takes the oldest `QUEUED` job by `extractionQueuedAt`
      2. claims it with `updateMany({ where: { id, extractionStatus: 'QUEUED' }, data: { extractionStatus: 'RUNNING' } })` and only proceeds when `count === 1`
      3. calls `extractJob(rawText)`
      4. on success, in one `$transaction`: re-reads the job (it may be gone; then stop), writes `DONE`, `extraction`, `extractedAt`, `extractedTextHash = hashPostText(rawText used)`, `extractionError: null`, and `fillableFields(current, data)`. It inserts `LlmCall { purpose: 'job-extraction', outcome: 'ok', … }`.
      5. on an `LlmError`: `FAILED`, `extractionError = err.userMessage`, and an `LlmCall` with `err.outcome` and `err.message`
      6. on any other error: `FAILED`, `'The AI returned data in an unexpected shape. Try again.'`, and an `LlmCall` with outcome `'error'`
      7. writes after a deleted job use `updateMany` or `deleteMany`-safe calls, so they never throw
  - `fakeLlm(behaviour: JobExtraction | Error | ((text: string) => JobExtraction | Error)): LlmProvider` in `test-app.ts`

- [ ] **Step 1: Write failing tests**
  - `apply-extraction.spec.ts`:
    - `fills title, company and salary when they are empty`
    - `keeps a title typed while the analysis ran` (job has a title, so no `title` key in the result)
    - `treats blank strings from the model as missing`
    - `does not fill salary values the job cannot hold` (fractional, negative, 20,000,000, min > max)
    - `only fills salary for THB per month, and only when both job values are empty`
  - `extraction.e2e-spec.ts` (`createTestApp({ llm: fakeLlm(…) })`, worker off):
    - `runOnce turns a pasted job into a DONE job with the fields filled`: the response from `GET /api/jobs/:id` passes `jobSchema`
    - `runOnce returns false when nothing is queued`
    - `a second claim of the same job gets nothing`: call `runOnce` twice in parallel; exactly one `LlmCall` row
    - `records an LlmCall with tokens and duration`
    - `invalid output marks the job FAILED with the shape message`
    - `a job deleted while RUNNING is dropped without throwing`: the fake provider deletes the job inside `extractJob`
    - `startup puts RUNNING jobs back in the queue`: set a job `RUNNING` with Prisma, run `onApplicationBootstrap`, expect `QUEUED`
    - `editing the post after DONE marks the analysis stale`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** → PASS
- [ ] **Step 5:** Commit `feat(api): background extraction worker with claim, recovery and call log`

---

### Task 5: `POST /api/jobs/:id/extract`, wake-up, per-user rate limit

**Files:**

- Create: `apps/api/src/common/user-throttler.guard.ts`
- Modify: `apps/api/src/app.module.ts` (`APP_GUARD` → `UserThrottlerGuard`), `apps/api/src/jobs/jobs.controller.ts`, `apps/api/src/jobs/jobs.service.ts`, `apps/api/test/extraction.e2e-spec.ts`

**Interfaces:**

- Consumes: Task 4 `ExtractionWorker.notify()`; M1 `TokenService.verifyAccess`, `ACCESS_COOKIE`.
- Produces:
  - `UserThrottlerGuard extends ThrottlerGuard`. It overrides `getTracker(req)`: returns `user:<id>` when the `access_token` cookie verifies, otherwise `req.ip`. The constructor injects the throttler options, storage and `Reflector` for `super`, plus `TokenService`. A route-level `getTracker` (the login one) still wins.
  - `JobsService.queueExtraction(userId, id): Promise<Job>`: 404 when the job is not owned; `BadRequestException(['rawText: …exact message…'])` when `rawText` is blank; unchanged when already `QUEUED`/`RUNNING`; otherwise `QUEUED`, `extractionQueuedAt = now`, `extractionError = null`, then `notify()`
  - `JobsService.create` also calls `notify()` after queueing
  - Route: `POST /api/jobs/:id/extract`, `@HttpCode(202)`, `@Throttle({ default: { limit: 10, ttl: 60_000 } })`, returns `Job`

- [ ] **Step 1: Write failing tests** (`extraction.e2e-spec.ts`):
  - `POST /extract queues a job and returns 202`
  - `POST /extract while queued is a no-op 202`
  - `POST /extract on a job without a post is 400`
  - `POST /extract on another user's job is 404`
  - `the 11th extract within a minute is 429, and another user is not affected`
  - `queued jobs fail with a clear message when Ollama is down, and can be retried`: the fake provider throws `LlmUnavailableError` for two queued jobs; `runOnce` ×2 → both `FAILED` with the exact message; switch the fake to succeed; `POST /extract` + `runOnce` → `DONE`
- [ ] **Step 2:** → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** → PASS. The M1 auth and login-limit tests are still green.
- [ ] **Step 5:** Commit `feat(api): queue analysis on demand with a per-user rate limit`

---

### Task 6: Web — client, polling, paste-first form, board card

**Files:**

- Create: `apps/web/src/lib/extraction.ts`, `apps/web/src/lib/extraction.test.ts`, `apps/web/src/components/extraction-badge.tsx`
- Modify: `apps/web/src/lib/api/jobs.ts` (`extractJob(id)`), `apps/web/src/components/job-board.tsx`, `apps/web/src/components/job-form.tsx`

**Interfaces:**

- Consumes: Task 1 types; Task 5 route.
- Produces:
  - `isAnalysing(status: ExtractionStatus): boolean` (QUEUED or RUNNING)
  - `pollInterval(data: Job | Job[] | undefined): number | false`: 2500 if any job is analysing, otherwise false
  - `jobTitle(job: Job): string`: `title` → `'Analysing…'` while analysing → `'Untitled job'`
  - `extractJob(id)`: `api(path, { method: 'POST', schema: jobSchema })`
  - `<ExtractionBadge status error? />`: "Queued" / "Analysing" (spinner) / "Analysis failed" (red); nothing for NONE or DONE
  - The board's `useQuery(JOBS_KEY)` gets `refetchInterval: (q) => pollInterval(q.state.data)`
  - Create form: the post textarea comes first and is labelled "Job post (paste the whole ad)". Title and company are labelled "(optional when you paste the post)". Field errors come from the new refinement (`rawText` path).

- [ ] **Step 1: Write failing tests** (`extraction.test.ts`):
  - `pollInterval is 2500 while any job is queued or running`
  - `pollInterval is false when nothing is analysing or there is no data`
  - `jobTitle prefers the title, then "Analysing…", then "Untitled job"`
- [ ] **Step 2:** `pnpm --filter @jobhunt/web test` → FAIL
- [ ] **Step 3:** Implement. Read `next/dist/docs` only if a Next API is touched.
- [ ] **Step 4:** → PASS. `pnpm --filter @jobhunt/web typecheck lint build` passes.
- [ ] **Step 5:** Commit `feat(web): paste-first job form, analysis badges and polling on the board`

---

### Task 7: Web — AI analysis panel on the job detail page

**Files:**

- Create: `apps/web/src/components/extraction-panel.tsx`
- Modify: `apps/web/src/components/job-detail.tsx`

**Interfaces:**

- Consumes: Task 6 helpers and `extractJob`.
- Produces: `<ExtractionPanel job={job} />`:
  - `NONE` with a post: a "Analyse with AI" button
  - `QUEUED`/`RUNNING`: the badge and "This usually takes 20–40 seconds."
  - `FAILED`: `extractionError` and "Try again"
  - `DONE`:
    - Required skills and Preferred skills as chips
    - experience (`min–max years`, `min+ years` or `—`)
    - salary (`25,000–37,000 THB / month` or "Not stated")
    - location, work mode, seniority, employment type
  - when `extractionStale`: "The post changed after this analysis." and "Re-analyse"
  - a "Re-analyse" button whenever the post is not empty
  - clicking it calls `extractJob`, updates `['jobs', id]` with the response and invalidates `JOBS_KEY` (exact)
  - the detail query uses `refetchInterval: (q) => pollInterval(q.state.data)`; when it changes from analysing to DONE, the edit form shows the filled title and company

- [ ] **Step 1:** No new unit test: the panel is presentational over Task 6 helpers that are already tested. The manual checks are in Task 9.
- [ ] **Step 2:** Implement
- [ ] **Step 3:** `pnpm --filter @jobhunt/web typecheck lint build` passes
- [ ] **Step 4:** Commit `feat(web): AI analysis panel with re-analyse and stale notice`

---

### Task 8: Evaluation script

**Files:**

- Create: `apps/api/eval/extract.ts`, `apps/api/eval/score.ts`, `apps/api/eval/posts/*.json` (the 5 synthetic bake-off posts and their answer keys, one file each), `apps/api/eval/private/.gitkeep`
- Modify: `.gitignore` (`apps/api/eval/private/*` and `!apps/api/eval/private/.gitkeep`), `apps/api/package.json` (`"eval:extract": "ts-node --transpile-only eval/extract.ts"`), `apps/api/tsconfig.json` if `eval/` needs to be type-checked

**Interfaces:**

- Consumes: Task 3 `OllamaProvider` (constructed directly from env defaults).
- Produces: `pnpm --filter @jobhunt/api eval:extract [--model <name>]`:
  - reads `eval/posts/*.json` and `eval/private/*.json`, each `{ id, text, expected }` (the bake-off answer-key format)
  - prints one line per post: `valid`, `score/9`, `seconds`, `promptTokens`, missed checks
  - prints a summary line
  - `score.ts` holds the bake-off scoring (`canon`, `splitSkills`, `matches`, `score`)

- [ ] **Step 1:** Implement (developer tooling against a real model; not unit-tested, not in CI)
- [ ] **Step 2:** With Ollama running, `pnpm --filter @jobhunt/api eval:extract` prints 5 valid lines and a summary average of at least 8.5/9. Copy the 3 real ads into `eval/private/` and run again; record the numbers in the ledger.
- [ ] **Step 3:** `git status` shows no file under `eval/private/` except `.gitkeep`
- [ ] **Step 4:** Commit `chore(api): eval:extract script with synthetic posts and a private folder for real ones`

---

### Task 9: Docker, README, end-to-end check with the real model

**Files:**

- Modify: `docker-compose.yml` (api env: `OLLAMA_URL: http://host.docker.internal:11434`, `OLLAMA_MODEL`, `EXTRACTION_WORKER: 'on'`, `extra_hosts: ['host.docker.internal:host-gateway']`), `README.md` (M2 section, env table, roadmap tick), `C:\Important_university\internship-doc\JobHunt-AI-Plan.md` (status line only)

- [ ] **Step 1:** Make the changes
- [ ] **Step 2:** `pnpm codegen && pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build` → all exit 0
- [ ] **Step 3:** Manual check with `pnpm dev` and real Ollama (drive D plugged in):
  - Paste each of the 3 real ads with title and company empty. Each card appears at once as "Analysing…", then fills in title and company (and salary for Watawaste).
  - Open one: the panel shows the skills.
  - Edit its post text: the stale notice appears; Re-analyse completes.
  - Quit Ollama: a re-analyse fails with "The AI service is not reachable. Is Ollama running?". Start Ollama again; "Try again" completes.
- [ ] **Step 4:** `docker compose up --build -d`, then through `localhost:3000` paste one ad and see it complete. That confirms the container reaches Ollama.
- [ ] **Step 5:** Commit `build: M2 compose settings and README`
