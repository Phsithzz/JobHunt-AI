# M2: Extract structured requirements from a pasted job post — Design

Date: 2026-12-01 · Status: draft for approval · Builds on M1 (`main` at `b53e230`)

## Why

The owner pastes job ads while job hunting. M2 lets a **local LLM (Ollama)** read the ad and
return structured data, which M3 will match against the owner's project evidence. The project's
purpose is learning how an LLM-backed app works in production terms (structured output,
background jobs, validation, observability), with no paid API.

## Goals

1. Paste a job ad on "Add job" and save it. Title and company may be left empty when the ad text
   is there.
2. The ad is analysed in the background. The board and the detail page show the progress
   (queued → analysing → done or failed).
3. When the analysis is done, the app stores the structured result. It fills **only the empty**
   job fields (title, company, salary) and never overwrites what the user typed.
4. The detail page shows what the AI found (skills required and preferred, experience, salary,
   location, work mode, seniority). It lets the user re-run the analysis and marks the result as
   out of date when the ad text was edited afterwards.
5. Every model call is recorded (model, tokens, duration, outcome).
6. A repeatable evaluation script reports accuracy and speed on sample posts.

**Non-goals:** matching against evidence (M3); chat or streaming (M4); a second model provider
(M7); scraping job boards; retries with backoff; Redis or another external queue.

**Anti-goals** (failures even if everything "works"):

- AI output that does not pass the schema gets stored or shown.
- AI values overwrite something the user typed.
- A long analysis blocks the UI, times out the proxy, or is lost when the tab is closed.
- Tests call a real model.

## Constraints

- **Hardware:** GTX 1650 with 4 GB VRAM and 15 GB RAM. Models live on removable drive `D:`
  (`D:\pheem`). If the drive or Ollama is missing, analysis fails cleanly with a message.
- **Model** (chosen by the owner after a bake-off, see Approaches): `qwen3.5:4b-q4_K_M`.
  - About 50% of it runs on the GPU.
  - Each post takes about 19–37 s, plus about 45 s to load on first use.
  - Settings: `think: false`, `temperature: 0`, `num_ctx: 8192`.
- **Ollama `format`:** Ollama turns the JSON schema into a grammar. Zod's `int()` adds
  `±9007199254740991` bounds, which must be removed from the schema before it is sent.
- **Next.js proxy:** the `/api` rewrite times out after 30 s (`proxyTimeout` default `30000`), so
  no request may wait for the model.
- **Docker:** the api container reaches the host's Ollama at `http://host.docker.internal:11434`.
  This was verified with Ollama bound to `127.0.0.1`, so Ollama does not need to be exposed on
  the network.
- Everything from M1 stays: Zod schemas in `@jobhunt/shared`, `/api` prefix, cookie auth with a
  global guard, owner-scoped queries (another user's job is a 404), Prisma 7, Jest e2e against
  `jobhunt_test`.

## Approaches considered

| Decision          | Chosen                                                       | Alternatives and why not                                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Model             | `qwen3.5:4b-q4_K_M`                                          | See the bake-off table below.                                                                                                                                                                                                                      |
| Long-running work | Background queue: `202 Accepted` plus a status the web polls | **Sync with long timeouts:** fragile (proxy, client and api timeouts all need raising), lost on tab close, parallel requests pile up in Ollama. **SSE streaming:** the output is JSON that is only useful once complete; SSE is saved for M4 chat. |
| Adding a job      | Paste-only; AI fills empty title, company and salary         | **Type everything, AI adds a panel:** retypes what the ad already says. **Panel plus "use AI values" button:** an extra step.                                                                                                                      |
| Queue             | In-process worker in the api, with state in Postgres         | **BullMQ/Redis:** a new service for a single-user local app.                                                                                                                                                                                       |

Bake-off on 8 posts (5 synthetic, 3 real ads pasted by the owner), scored on 9 points per post:

| Model               | On GPU | Seconds per post | Synthetic | Real |
| ------------------- | ------ | ---------------- | --------- | ---- |
| `qwen3.5:2b-q4_K_M` | 100%   | 5–11             | 8.82      | 8.50 |
| `qwen3.5:4b-q4_K_M` | ~50%   | 19–37            | 8.93      | 8.92 |

On the longest real ad, which carried job-board UI noise, the 2b listed nearly every skill in
both lists and returned a wrong location. The 4b was clean.

## Design

### Shared schemas (`packages/shared/src/extraction.ts`)

`jobExtractionSchema` is the exact shape the bake-off validated:

| Field                  | Type                                                                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `title`                | `string`                                                                                                                             |
| `company`              | `string \| null`                                                                                                                     |
| `seniority`            | `'intern' \| 'junior' \| 'mid' \| 'senior' \| 'lead' \| 'unknown'`                                                                   |
| `employmentType`       | `'full-time' \| 'part-time' \| 'contract' \| 'internship' \| 'unknown'`                                                              |
| `yearsOfExperienceMin` | `int \| null`                                                                                                                        |
| `yearsOfExperienceMax` | `int \| null`                                                                                                                        |
| `salary`               | `{ min: number \| null, max: number \| null, currency: /^[A-Z]{3}$/ \| null, period: 'hour' \| 'day' \| 'month' \| 'year' \| null }` |
| `location`             | `string \| null`                                                                                                                     |
| `workMode`             | `'onsite' \| 'hybrid' \| 'remote' \| 'unknown'`                                                                                      |
| `requiredSkills`       | `string[]`                                                                                                                           |
| `preferredSkills`      | `string[]`                                                                                                                           |

Also exported: `extractionStatusSchema` = `NONE | QUEUED | RUNNING | DONE | FAILED`.

`jobSchema` (the response shape) gains:

- `title` and `company` become nullable
- `extractionStatus`
- `extraction: JobExtraction | null`
- `extractionError: string | null`
- `extractedAt: ISO | null`
- `extractionStale: boolean`

`createJobSchema` changes:

- `title` and `company` become optional (still trimmed, 1–200 characters when present).
- Refinement: either both `title` and `company` are given, or `rawText` has at least 50
  characters after trimming. The error goes on path `rawText` with the message
  "Paste the job post, or fill in the title and company".

`updateJobSchema` changes: `title` and `company` accept `null`. Clearing them is only allowed
when the stored `rawText` is not empty; the service checks this and returns 400 otherwise.

### Data model (Prisma migration `m2_extraction`)

- `Job.title` and `Job.company` become nullable.
- New on `Job`:
  - `extractionStatus ExtractionStatus @default(NONE)`
  - `extraction Json?`
  - `extractionError String?`
  - `extractedAt DateTime?`
  - `extractedTextHash String?` (SHA-256 of the `rawText` that was analysed)
  - `extractionQueuedAt DateTime?` (FIFO order)
- New `@@index([extractionStatus, extractionQueuedAt])`.
- New model `LlmCall`:
  - `id`, `userId` → User (Cascade), `jobId String?` → Job (`onDelete: SetNull`)
  - `purpose` (`'job-extraction'`), `model`
  - `promptTokens Int?`, `outputTokens Int?`, `durationMs Int`
  - `outcome` (`'ok' | 'invalid-output' | 'unavailable' | 'timeout' | 'error'`)
  - `error String?`, `createdAt`

`extractionStale` is computed when the response is built, never stored:
`status = DONE` and `sha256(rawText) ≠ extractedTextHash`.

The response mapper parses the stored `extraction` JSON with `jobExtractionSchema.safeParse`. A
stored value that no longer fits (the schema changed in a later milestone) is returned as
`extraction: null` with `extractionStale: true`, so the UI offers "Re-analyse" instead of
crashing.

### LLM layer (`apps/api/src/llm/`)

- **`LlmProvider`** (injection token `LLM_PROVIDER`):
  `extractJob(text: string): Promise<{ data: JobExtraction; usage: { model; promptTokens; outputTokens; durationMs } }>`
- **Typed errors**, all extending `LlmError`:
  - `LlmUnavailableError`: network error, 5xx, model not found
  - `LlmTimeoutError`
  - `LlmInvalidOutputError`: not JSON, or fails Zod; the raw text is kept for the log
- **`OllamaProvider`**:
  - `POST {OLLAMA_URL}/api/chat` with `stream: false`, `think: false`, `format: <schema>`,
    `options: { temperature: 0, num_ctx: OLLAMA_NUM_CTX }`, `keep_alive: '10m'`
  - Messages: the system rules from the bake-off (the v2 prompt, including the schema as text),
    then the post as a user message wrapped in `<<<` / `>>>`. The post text is never put in the
    system message.
  - Timeout: `OLLAMA_TIMEOUT_MS` (default 180000).
  - The Ollama API model name comes from `OLLAMA_MODEL`.
- The Zod-to-JSON-Schema conversion, with the integer bounds stripped, lives in one function
  that has its own unit test.

### Background extraction (`apps/api/src/jobs/extraction/`)

- **Enqueue:** set `status = QUEUED`, `extractionQueuedAt = now`, clear `extractionError`, then
  wake the worker. This happens on job create when `rawText` is not empty, and on
  `POST /api/jobs/:id/extract`.
- **`POST /api/jobs/:id/extract`:**
  - Owner-scoped; another user's or a missing job is a 404.
  - Empty `rawText` → 400.
  - Already `QUEUED` or `RUNNING` → `202` with the unchanged job (idempotent).
  - Otherwise `202` with the job after enqueueing.
  - Rate limit: 10 per minute, tracked per user id.
  - The global `ThrottlerGuard` may run before `JwtAuthGuard` has set `req.userId`, so the
    tracker must not depend on guard order. It reads the user id from the verified
    `access_token` cookie through `TokenService.verifyAccess` and falls back to `req.ip`. An e2e
    test proves that two users have separate buckets.
- **`ExtractionWorker`:**
  - On bootstrap it resets `RUNNING` to `QUEUED` (recovers work cut off by a restart).
  - Processes one job at a time. To claim the oldest `QUEUED` job it runs
    `updateMany where { id, extractionStatus: QUEUED } → RUNNING` and only proceeds when the count
    is 1.
  - It wakes on enqueue, plus a 5 s fallback poll.
  - Controlled by `EXTRACTION_WORKER=on|off` (default `on`; e2e tests set `off` and call
    `runOnce()`).
- **On success,** one transaction:
  - `status = DONE`, store `extraction`, `extractedAt`, `extractedTextHash`.
  - Fill `title` and `company` if they are null now (`company` only if the extraction has one).
  - Fill `salaryMin` and `salaryMax` only when **both** are null on the job and the extraction is
    `THB` per `month`. Other currencies and periods stay in the extraction only, because the job
    fields mean THB per month.
  - Insert an `LlmCall` with `outcome = 'ok'`.
- **On failure:** `status = FAILED`, `extractionError` = a short message for the user
  (table below), and an `LlmCall` with the outcome and the raw error.

  | Error           | Message shown                                             |
  | --------------- | --------------------------------------------------------- |
  | unavailable     | "The AI service is not reachable. Is Ollama running?"     |
  | model not found | "The AI model is not installed (is drive D connected?)"   |
  | timeout         | "The AI took too long. Try again."                        |
  | invalid output  | "The AI returned data in an unexpected shape. Try again." |

- **The job changes while it is being analysed:**
  - Deleted: the worker's update finds nothing and the result is dropped.
  - `rawText` edited: the stored hash shows the result is stale.

### Web (`apps/web`)

- **New job form:** the post-text textarea comes first. Title and company are labelled "optional
  when you paste the post". Field errors come from the new refinement.
- **Board card:**
  - If the title is null: "Analysing…" while `QUEUED`/`RUNNING`, otherwise "Untitled job".
  - A small status badge for `QUEUED`/`RUNNING` (spinner) and `FAILED` (red).
  - While any job is `QUEUED` or `RUNNING`, `useQuery(['jobs'])` uses
    `refetchInterval: 2500`, and `false` otherwise.
- **Detail page:** an "AI analysis" panel showing:
  - the status
  - when done: skills (required and preferred, as chips), experience, salary (with currency and
    period), location, work mode, seniority and employment type
  - a stale notice with a "Re-analyse" button when `extractionStale`
  - on failure: the error message plus "Try again"
  - a "Re-analyse" button that is always available when `rawText` is not empty

  The same `refetchInterval` rule applies to `['jobs', id]`.

- Client functions: `extractJob(id)` → `POST /api/jobs/:id/extract`. The existing calls stay.
  Polling needs no proxy or timeout changes.

### Configuration

| Variable            | Default                  | Docker compose                      |
| ------------------- | ------------------------ | ----------------------------------- |
| `OLLAMA_URL`        | `http://localhost:11434` | `http://host.docker.internal:11434` |
| `OLLAMA_MODEL`      | `qwen3.5:4b-q4_K_M`      | same                                |
| `OLLAMA_NUM_CTX`    | `8192`                   | same                                |
| `OLLAMA_TIMEOUT_MS` | `180000`                 | same                                |
| `EXTRACTION_WORKER` | `on`                     | `on` (tests: `off`)                 |

All are validated by `validateEnv`.

### Evaluation (`apps/api/eval/`)

`pnpm --filter @jobhunt/api eval:extract [--model <name>]` runs the real provider over:

- `eval/posts/*.json`: committed synthetic posts with answer keys, from the bake-off
- `eval/private/*.json`: gitignored; real ads the owner pastes in

It prints, for each post and as a summary: valid JSON, a score out of 9, seconds and tokens. It
is never run in CI.

## Testing

- **Unit (shared):** the extraction schema, and the create refinement (paste-only passes; neither
  text nor title/company fails).
- **Unit (api):**
  - schema-to-format conversion (bounds removed)
  - `OllamaProvider` with a mocked `fetch`: request body, success, invalid JSON, Zod failure,
    404 model, network error, timeout
  - worker rules with a fake provider: fills only empty fields, salary rule (THB/month only, both
    empty), failure messages, the claim race (a second claim gets nothing), restart reset
- **E2e (fake provider through `LLM_PROVIDER`, worker off, `runOnce()`):**
  - Paste-only create → `QUEUED` → `runOnce` → `DONE` with title and company filled.
  - The user's own title is not overwritten.
  - `POST /extract`: 202, idempotent while queued; 400 with empty text; another user's job → 404.
  - Invalid output → `FAILED` with a message, and an `LlmCall` row recorded.
  - Editing `rawText` after `DONE` → `extractionStale: true`.
  - The per-user rate limit on `/extract`: the 11th call in a minute is a 429, and a second
    user is not affected.
  - A job deleted while `RUNNING`: the worker drops the result without throwing.
- **Web unit:** the polling-interval helper (polls only while something is queued or running).
- **Manual, against the real Ollama:**
  - Paste the 3 real ads: each card appears at once, then fills in.
  - Stop Ollama: a clear failure appears, and "Try again" works after restarting it.
  - The eval script on the committed and private posts.

## Left to the builder

- UI copy and layout details beyond the messages above.
- Exact poll and back-off numbers within the stated bounds.
- How skills are styled.
- How to unit-test the worker's wake/poll loop. It must stay deterministic in tests: no real
  timers.
