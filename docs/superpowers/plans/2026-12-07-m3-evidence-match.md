# M3: Evidence Facts and Job Matching — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The user stores evidence facts from their real projects; a job is matched against them skill by skill, with every citation checked by the api and the score computed in code; the chat cites the facts and the page shows each citation as a chip.

**Architecture:** Facts are a new `EvidenceFact` table with CRUD routes and a `/facts` page. A match is a second kind of background task on the job table (`matchStatus`), run by the one AI worker that also runs analyses. `selectFacts` labels the facts that fit (`F1…`), the model answers per skill label (`S1…`) through Ollama structured output, and the pure `checkMatch` drops citations it did not offer and computes the score. The chat gets the same labelled facts; when an answer is saved its labels are rewritten to `[fact:<id>]` or `[fact:unknown]`.

**Tech Stack:** NestJS 12, Prisma 7.10.1, Zod 4.6 (`z.toJSONSchema`), Ollama 0.40 `/api/chat` with `format`, Next.js 16 + TanStack Query 5, Jest + Supertest.

**Spec:** `docs/superpowers/specs/2026-12-07-m3-evidence-match-design.md`

## Global Constraints

- Branch `feat/m3-evidence-match`. One commit per task, ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Do not push without asking. Keep the branch after merging.
- No new dependencies. fetch only on the web.
- Tests never call Ollama; e2e runs with `EXTRACTION_WORKER=off` and the fake `LLM_PROVIDER`. Facts in tests, fixtures and docs are invented, never the owner's real projects.
- Every fact read and write is scoped by `userId`; another user's fact or job answers 404 like a missing one.
- Ollama match call: `stream: false`, `think: false`, `format: z.toJSONSchema(matchOutputSchema)`, `keep_alive: '10m'`, `options: { temperature: 0, num_ctx: OLLAMA_NUM_CTX, num_predict: 1536 }` (`MATCH_NUM_PREDICT = 1536`). Facts and skills go only in **user** messages.
- Labels: facts `F1…Fn` in selection order; skills `S1…Sn`, required first. Saved chat citations: `[fact:<id>]`, `[fact:unknown]`. History back to the model: a selected fact → its new label, an unselected one → `[fact]`, `[fact:unknown]` → `[no evidence]`.
- Token estimate everywhere: `Math.ceil(text.length / 2)`. Chat facts cap: `2_500`. Match facts budget: `numCtx − 1536 − 512 − estimate(system prompt + skills text)`.
- Score: `round(100 × (2 × requiredMatched + preferredMatched) / (2 × requiredTotal + preferredTotal))`; a skill is matched by one valid fact. `recommendedProjects`: top 3 by matched skills, ties by project name.
- `LlmCall.purpose` for a match: `job-match`.
- User-facing strings, copied exactly:
  - `Analyse the post first.`
  - `The analysis found no skills to match.`
  - `Add some facts about your projects first.`
  - `Match with my facts` (panel title), `My facts` (nav link), `No evidence`
  - `The AI cited 1 fact that does not exist; it was ignored.` / `The AI cited N facts that do not exist; they were ignored.`
  - `Your facts or the post analysis changed since this match.`
  - Model failures reuse `LlmError.userMessage`; an unexpected failure uses `The AI returned data in an unexpected shape. Try again.`

## Review Focus

1. **The model cites a fact it was not shown** (exists, or belongs to another user, or `F99`). Expected: dropped, counted, never raises the score. Pinned in Task 5 (`a label not offered is dropped and counted`) and Task 8 (`a fake citation is ignored and does not raise the score`).
2. **The model writes a skill's name instead of its label, or skips a skill.** Expected: that skill shows "No evidence"; the match still saves. Pinned in Task 5 (`a verdict for an unknown skill label is ignored`, `a skill without a verdict has no evidence`).
3. **A fact is deleted after a match or a chat answer cited it.** Expected: the match turns stale; the chat chip says the fact was deleted. Pinned in Task 8 (`deleting a cited fact makes the match stale`) and Task 12 (`an id the user no longer has is a deleted citation`).
4. **`[F3]` arrives split across stream chunks.** Expected: the saved answer still resolves it. Pinned in Task 9 (`labels split across deltas are resolved in the saved answer`).
5. **Hundreds of facts.** Expected: the prompt stays inside the budget and the most relevant facts go in. Pinned in Task 4 (`200 facts stay within the budget, most relevant first`).

---

### Task 1: Shared schemas for facts and matches

**Files:**

- Create: `packages/shared/src/facts.ts`, `packages/shared/src/facts.test.ts`, `packages/shared/src/match.ts`, `packages/shared/src/match.test.ts`
- Modify: `packages/shared/src/jobs.ts`, `packages/shared/src/jobs.test.ts`, `packages/shared/src/index.ts`

**Interfaces:**

- Produces (`facts.ts`):
  - `MAX_FACT_TAGS = 12`; `createFactSchema = z.object({ project: trimmed 1–100, statement: trimmed 1–500, source: trimmed ≤ 500 | null (empty string → null, default null), tags: array ≤ 12 of trimmed 1–40, duplicates removed case-insensitively keeping the first spelling, default [] })`; `updateFactSchema = createFactSchema.partial()` (at least one field); types `CreateFactInput`, `UpdateFactInput`
  - `factSchema = { id, project, statement, source: string | null, tags: string[], createdAt: iso, updatedAt: iso }`, `factListSchema`, type `Fact`
- Produces (`match.ts`):
  - `matchOutputSchema = z.object({ verdicts: z.array(z.object({ skill: z.string().regex(/^S\d+$/), facts: z.array(z.string().regex(/^F\d+$/)), reason: z.string() })) })`, type `MatchOutput`
  - `jobMatchSchema = { score: int 0–100, required: { matched: int, total: int }, preferred: { matched: int, total: int }, skills: [{ skill: string, kind: 'required' | 'preferred', factIds: string[], reason: string | null }], recommendedProjects: [{ project: string, skills: int }] (max 3), rejectedCitations: int ≥ 0 }`, type `JobMatch`
- Produces (`jobs.ts`): `jobSchema` gains `matchStatus: extractionStatusSchema`, `match: jobMatchSchema.nullable()`, `matchError: string | null`, `matchedAt: iso | null`, `matchStale: boolean`

- [ ] **Step 1: Write failing tests**
  - `facts.test.ts`: `create: trims fields, turns an empty source into null`; `create: removes duplicate tags ignoring case and keeps the first spelling` (`['Flutter','flutter',' Dart ']` → `['Flutter','Dart']`); `create: rejects an empty statement, 501 characters and 13 tags`; `update: rejects an empty object`
  - `match.test.ts`: `output: accepts S/F labels and rejects other ids` (`{ skill: 'Flutter' }` fails, `facts: ['cmx123']` fails); `match: score must be 0–100`
  - `jobs.test.ts`: the existing job fixture gains `matchStatus: 'NONE', match: null, matchError: null, matchedAt: null, matchStale: false` and still parses
- [ ] **Step 2:** `pnpm --filter @jobhunt/shared test` → FAIL
- [ ] **Step 3:** Implement and export from `index.ts`
- [ ] **Step 4:** `pnpm --filter @jobhunt/shared test && pnpm --filter @jobhunt/shared build` → PASS
- [ ] **Step 5:** Commit `feat(shared): fact and match schemas`

### Task 2: Database and the job's match fields

**Files:**

- Modify: `apps/api/prisma/schema.prisma`; migration `apps/api/prisma/migrations/<timestamp>_m3_evidence_match/`; `apps/api/src/jobs/job.mapper.ts`, `job.mapper.spec.ts`; `apps/api/src/jobs/jobs.service.ts`; `apps/api/test/support/test-app.ts` (`resetDb` truncates `"EvidenceFact"` too)

**Interfaces:**

- Produces:
  - `model EvidenceFact { id String @id @default(cuid()), userId (→ User, onDelete: Cascade), project String, statement String, source String?, tags String[], createdAt @default(now()), updatedAt @updatedAt, @@index([userId, project]) }`
  - `User.factsChangedAt DateTime?`, `User.facts EvidenceFact[]`
  - `Job.matchStatus ExtractionStatus @default(NONE)`, `matchQueuedAt DateTime?`, `matchError String?`, `match Json?`, `matchedAt DateTime?`, `@@index([matchStatus, matchQueuedAt])`
  - `toJobDto(job: JobRow, factsChangedAt: Date | null): Job` — `match` parsed with `jobMatchSchema.safeParse` (invalid → null); `matchStale = matchStatus === 'DONE' && (match === null || (factsChangedAt !== null && matchedAt < factsChangedAt) || (extractedAt !== null && matchedAt < extractedAt))`
  - `JobsService` reads the user's `factsChangedAt` once per call and passes it to every `toJobDto`

- [ ] **Step 1: Write failing tests** in `job.mapper.spec.ts`:
  - `a match is stale after the facts changed`
  - `a match is stale after a newer analysis`
  - `a match is fresh when nothing changed since, and when facts never changed`
  - `a stored match that no longer fits the schema is sent as null and stale`
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test -- job.mapper` → FAIL
- [ ] **Step 3:** Edit the schema; `pnpm --filter @jobhunt/api exec prisma migrate dev --name m3_evidence_match`; **then `pnpm --filter @jobhunt/api exec prisma generate`** (Prisma 7 does not regenerate on migrate); implement the mapper and service changes
- [ ] **Step 4:** `pnpm --filter @jobhunt/api test && pnpm --filter @jobhunt/api test:e2e` → PASS (existing job e2e unchanged)
- [ ] **Step 5:** Commit `feat(api): evidence fact table and match fields on jobs`

### Task 3: Facts API

**Files:**

- Create: `apps/api/src/facts/facts.module.ts`, `facts.controller.ts`, `facts.service.ts`, `fact.mapper.ts`, `apps/api/test/facts.e2e-spec.ts`
- Modify: `apps/api/src/app.module.ts`

**Interfaces:**

- Produces:
  - `@ApiTags('facts') @Controller('facts')`: `GET` → `Fact[]` ordered by `project` asc then `createdAt` desc; `POST` (201) `@Body({ schema: createFactSchema })`; `PATCH :id` `@Body({ schema: updateFactSchema })`; `DELETE :id` (204)
  - `FactsService.list/create/update/remove(userId, …)`; every write also sets `User.factsChangedAt = now()` in the same transaction; another user's id → `NotFoundException('Fact not found')`. `FactsModule` exports `FactsService`.
  - `toFactDto(row): Fact`

- [ ] **Step 1: Write failing tests** in `facts.e2e-spec.ts`:
  - `creates, lists by project, updates and deletes a fact`
  - `rejects invalid input with 400`
  - `another user's fact is 404 for patch and delete, and not listed`
  - `every write moves factsChangedAt forward`
  - `requires authentication`
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test:e2e -- facts` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/api test:e2e` → PASS
- [ ] **Step 5:** Commit `feat(api): evidence facts CRUD`

### Task 4: Choosing and labelling facts

**Files:**

- Create: `apps/api/src/llm/estimate-tokens.ts`, `apps/api/src/facts/select-facts.ts`, `select-facts.spec.ts`
- Modify: `apps/api/src/chat/chat-prompt.ts` (import `estimateTokens` instead of its local copy)

**Interfaces:**

- Produces:
  - `estimateTokens(text: string): number` (`Math.ceil(text.length / 2)`)
  - `interface FactForPrompt { id: string; project: string; statement: string; tags: string[]; updatedAt: Date }`; `interface LabelledFact extends FactForPrompt { label: string }`
  - `selectFacts(facts: FactForPrompt[], skills: string[], budgetTokens: number, priorityIds?: ReadonlySet<string>): LabelledFact[]` — order: priority ids first, then relevance (how many skills appear case-insensitively in the fact's tags or statement) descending, then `updatedAt` newest; add while `estimateTokens(factLine)` fits the remaining budget (skip a fact that does not fit, keep trying smaller ones); label `F1…` in the final order
  - `factLine(fact: LabelledFact): string` → `[F1] (Hotel Booking) <statement> Tags: Jest, Supertest` (no `Tags:` part when there are none)

- [ ] **Step 1: Write failing tests** in `select-facts.spec.ts`:
  - `orders by relevance to the skills, then newest`
  - `facts with no relevance still fill leftover room`
  - `200 facts stay within the budget, most relevant first`
  - `priority facts come first`
  - `factLine formats project, statement and tags`
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test -- select-facts` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/api test` → PASS
- [ ] **Step 5:** Commit `feat(api): choose and label facts for a prompt`

### Task 5: Checking a match

**Files:**

- Create: `apps/api/src/match/check-match.ts`, `check-match.spec.ts`, `apps/api/src/match/match-prompt.ts`, `match-prompt.spec.ts`

**Interfaces:**

- Consumes: Task 1 `MatchOutput`, `JobMatch`; Task 4 `LabelledFact`, `factLine`, `estimateTokens`
- Produces:
  - `interface MatchSkill { label: string; skill: string; kind: 'required' | 'preferred' }`
  - `labelSkills(extraction: JobExtraction): MatchSkill[]` — trimmed, empty dropped, duplicates (case-insensitive) dropped, a preferred skill also required is dropped; required first; `S1…`
  - `checkMatch(input: { skills: MatchSkill[]; facts: LabelledFact[]; output: MatchOutput }): JobMatch` — verdicts for the same label merge (reason from the first); cited labels not among `facts` are dropped and counted once per verdict; `factIds` unique in cited order; `reason` trimmed, cut to 300 chars, `null` when empty or when there is no verdict; score and `recommendedProjects` per Global Constraints
  - `MATCH_NUM_PREDICT = 1536`; `MATCH_SYSTEM_PROMPT` (rules from the spec's Match prompt); `buildMatchPrompt(skills: MatchSkill[], facts: LabelledFact[]): LlmChatMessage[]` → `[system, user]` with `Skills the job asks for:` lines `S1 (required): Flutter` and `Facts about the user:` lines from `factLine`; `matchFactBudget(numCtx: number, skills: MatchSkill[]): number`

- [ ] **Step 1: Write failing tests**
  - `check-match.spec.ts`: `a label not offered is dropped and counted`; `a skill whose only citation was fake has no evidence`; `a verdict for an unknown skill label is ignored`; `a skill without a verdict has no evidence`; `verdicts for the same skill merge`; `score counts required skills double` (2 of 3 required + 1 of 2 preferred → `round(100 × 5 / 8)` = 63); `recommends the top 3 projects by matched skills`; `labelSkills: required first, duplicates and required-in-preferred dropped`
  - `match-prompt.spec.ts`: `skills and facts go in the user message, not the system prompt`; `the fact budget leaves room for the answer`
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test -- check-match match-prompt` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/api test` → PASS
- [ ] **Step 5:** Commit `feat(api): check a model's match and compute the score`

### Task 6: The model call for a match

**Files:**

- Modify: `apps/api/src/llm/llm-provider.ts`, `ollama.provider.ts`, `ollama.provider.spec.ts`, `apps/api/test/support/test-app.ts`

**Interfaces:**

- Produces:
  - `LlmProvider.matchJob(messages: LlmChatMessage[]): Promise<{ data: MatchOutput; usage: LlmUsage }>`
  - `OllamaProvider.matchJob`: the request in Global Constraints; errors map like `extractJob` (unreachable, timeout, model missing, `LlmInputTooLongError` when `prompt_eval_count >= numCtx − headroom`, `LlmInvalidOutputError` for non-JSON or a shape `matchOutputSchema` rejects). Share the non-streaming request code with `extractJob` instead of copying it.
  - `fakeLlm(behaviour, chat?, match?)`: `match: MatchOutput | Error | ((messages: LlmChatMessage[]) => MatchOutput | Error | Promise<MatchOutput | Error>)`, default `new LlmUnavailableError('No language model in tests')`; records `matchCalls: LlmChatMessage[][]`; usage `{ model: 'fake-model', promptTokens: 1104, outputTokens: 388, durationMs: 4321 }` exported as `FAKE_MATCH_USAGE`

- [ ] **Step 1: Write failing tests** in `ollama.provider.spec.ts` (`describe('matchJob')`): `sends the match schema as format with temperature 0 and num_predict 1536`; `returns validated verdicts and usage`; `an answer that does not fit the schema is LlmInvalidOutputError`; `a full context is LlmInputTooLongError`
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test -- ollama.provider` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/api test && pnpm --filter @jobhunt/api typecheck` → PASS
- [ ] **Step 5:** Commit `feat(api): structured match call to Ollama`

### Task 7: One AI worker for two kinds of task

Behaviour-preserving refactor: analyses work exactly as before.

**Files:**

- Create: `apps/api/src/jobs/ai-worker/ai.worker.ts`, `ai-worker.module.ts`, `ai-task.ts`, `apps/api/src/jobs/extraction/extraction.task.ts`
- Delete: `apps/api/src/jobs/extraction/extraction.worker.ts`, `extraction.module.ts` (their code moves)
- Modify: `jobs.module.ts`, `jobs.service.ts`, `apps/api/src/chat/chat.module.ts`, `chat.service.ts`, `apps/api/test/extraction.e2e-spec.ts`, `apps/api/test/chat.e2e-spec.ts`, `apps/api/test/health.e2e-spec.ts` (mock gains what recovery now calls)

**Interfaces:**

- Produces:
  - `interface AiTask { readonly name: string; next(): Promise<{ id: string; queuedAt: Date } | null>; claim(id: string): Promise<boolean>; run(id: string): Promise<void>; recover(): Promise<number> }` — `run` never throws (it saves the failure)
  - `ExtractionTask implements AiTask` — today's query, claim, save-result and save-failure code
  - `AiWorker` with today's `notify()`, `runOnce(): Promise<boolean>`, `running: boolean`, startup recovery and `GpuGate` pause; `runOnce` asks every task for `next()`, takes the oldest `queuedAt` (earlier entry in the task list wins a tie), claims and runs it. Tasks list: `[ExtractionTask]` now, `MatchTask` joins in Task 8. `EXTRACTION_WORKER` still turns it on and off.
  - `AiWorkerModule` exports `AiWorker`

- [ ] **Step 1:** Rename `ExtractionWorker` → `AiWorker` in the e2e specs and add to `extraction.e2e-spec.ts`: `takes the oldest queued task first` (two queued jobs, the older runs first)
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test:e2e` → FAIL (no `AiWorker`)
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/api test && pnpm --filter @jobhunt/api test:e2e` → PASS, every existing extraction and chat test unchanged apart from the class name
- [ ] **Step 5:** Commit `refactor(api): one AI worker that runs queued tasks`

### Task 8: Matching a job

**Files:**

- Create: `apps/api/src/match/match.task.ts`, `apps/api/test/match.e2e-spec.ts`
- Modify: `ai-worker.module.ts` (imports `FactsModule`, adds `MatchTask` after `ExtractionTask`), `jobs.service.ts`, `jobs.controller.ts`, `apps/api/src/facts/facts.service.ts`

**Interfaces:**

- Consumes: Tasks 2–7
- Produces:
  - `FactsService.forPrompt(userId: string): Promise<FactForPrompt[]>` (also used by the chat in Task 9)
  - `POST /api/jobs/:id/match` → 202 `Job`; `@Throttle({ default: { limit: 10, ttl: 60_000 } })`; `JobsService.queueMatch(userId, id)`: 404 when not owned; 400 `[Analyse the post first.]` unless `extractionStatus === 'DONE'` with an extraction; 400 `[The analysis found no skills to match.]` when `labelSkills` is empty; 400 `[Add some facts about your projects first.]` when the user has no facts; already QUEUED or RUNNING → returned unchanged; else `matchStatus QUEUED`, `matchQueuedAt now`, `matchError null`, then `worker.notify()`
  - `MatchTask implements AiTask` (`name 'match'`): `run` loads job + facts, `labelSkills`, `selectFacts(facts, skills.map(s => s.skill), matchFactBudget(...))`, `buildMatchPrompt`, `llm.matchJob`, `checkMatch`; saves `match`, `matchedAt`, DONE and an `LlmCall` (`job-match`) in one transaction, guarded by `matchStatus: 'RUNNING'` like extraction; a refusal reason found at run time (no analysis, no skills, no facts) → FAILED with that message and no model call; model errors → FAILED with `userMessage`

- [ ] **Step 1: Write failing tests** in `match.e2e-spec.ts` (fake model; `runOnce()` called directly):
  - `refuses with 400 without an analysis, without skills, and without facts`
  - `queues with 202 and a second request changes nothing`
  - `runs a match: verdicts become fact ids, score and an LlmCall with purpose job-match`
  - `a fake citation is ignored and does not raise the score` (model cites `F99` for the only required skill → `score 0`, `rejectedCitations 1`)
  - `another user's facts never reach the prompt` (the prompt in `llm.matchCalls[0]` has none of Bob's statements)
  - `deleting a cited fact makes the match stale`
  - `a model failure leaves FAILED with its message`
  - `an analysis queued before a match runs first`
  - `a chat pauses matches too` (`gate.chatStarted()` → `runOnce()` is false and the match stays QUEUED)
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test:e2e -- match` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/api test && pnpm --filter @jobhunt/api test:e2e` → PASS
- [ ] **Step 5:** Commit `feat(api): match a job against the user's facts`

### Task 9: Chat with facts and checked citations

**Files:**

- Create: `apps/api/src/chat/citations.ts`, `citations.spec.ts`
- Modify: `apps/api/src/chat/chat-prompt.ts`, `chat-prompt.spec.ts`, `chat.service.ts`, `chat.module.ts` (imports `FactsModule`), `apps/api/test/chat.e2e-spec.ts`

**Interfaces:**

- Produces:
  - `resolveCitations(text: string, labels: ReadonlyMap<string, string>): string` — `[F<n>]` → `[fact:<id>]` when the label is in `labels` (label → id), else `[fact:unknown]`; nothing else changes
  - `labelCitations(text: string, ids: ReadonlyMap<string, string>): string` — `[fact:<id>]` → that id's label (id → label) or `[fact]`; `[fact:unknown]` → `[no evidence]`
  - `buildChatPrompt` input gains `facts: LabelledFact[]`; the job message gains `Facts about the user:` (one `factLine` each) when there are facts; the system prompt uses the cite-the-facts rules when there are facts and today's no-information rule when there are none
  - `StartedChat` gains `labels: Map<string, string>` (label → id); `start` selects facts with `selectFacts(facts, skills, 2_500, idsCitedInTheLast6Turns)` (skills from the analysis, `[]` without one), rewrites history with `labelCitations`; `finish` saves `resolveCitations(text, labels)` for DONE, STOPPED and FAILED alike, so `done` carries the rewritten text

- [ ] **Step 1: Write failing tests**
  - `citations.spec.ts`: `resolves offered labels to ids`; `marks a label that was not offered as unknown`; `resolves a label at the very end`; `labels history citations and marks removed ones`
  - `chat-prompt.spec.ts`: `with facts: the job message lists them and the rules require citing them`; `without facts: the no-information rule stays`
  - `chat.e2e-spec.ts`: `the prompt holds the user's facts, not another user's`; `labels split across deltas are resolved in the saved answer` (deltas `'Built it [F'`, `'1] and [F9]'` → saved `Built it [fact:<id>] and [fact:unknown]`); `history citations go back to the model as labels`
- [ ] **Step 2:** `pnpm --filter @jobhunt/api test -- citations chat-prompt && pnpm --filter @jobhunt/api test:e2e -- chat` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/api test && pnpm --filter @jobhunt/api test:e2e` → PASS
- [ ] **Step 5:** Commit `feat(api): chat cites the user's facts and the api checks each citation`

### Task 10: Web: the facts page

**Files:**

- Create: `apps/web/src/app/(app)/layout.tsx` (the header from `jobs/layout.tsx`, plus links `Jobs` and `My facts`), `apps/web/src/app/(app)/facts/page.tsx`, `apps/web/src/components/facts-page.tsx`, `apps/web/src/lib/api/facts.ts`, `apps/web/src/lib/facts.ts`, `apps/web/src/lib/facts.test.ts`
- Move: `apps/web/src/app/jobs/**` → `apps/web/src/app/(app)/jobs/**` (URLs unchanged; `jobs/layout.tsx` is replaced by the group layout)

**Interfaces:**

- Produces:
  - `lib/api/facts.ts`: `FACTS_KEY = ['facts']`, `listFacts(signal?)`, `createFact(input)`, `updateFact(id, input)`, `deleteFact(id)` via `api()`
  - `lib/facts.ts`: `parseTags(text: string): string[]` (comma-separated, trimmed, empty dropped); `groupByProject(facts: Fact[]): Array<{ project: string; facts: Fact[] }>` (projects A–Z, facts in api order)
  - `FactsPage`: groups; quick-add form (project input with a `datalist` of existing projects, statement textarea, source, tags text) that after a save keeps project, source and tags, clears the statement and focuses it; edit in place; delete with Confirm/Cancel; an empty state saying what a good fact is (one checkable statement, with where to see it)

- [ ] **Step 1: Write failing tests** in `facts.test.ts`: `parseTags splits on commas and drops empty parts`; `groupByProject sorts projects and keeps fact order`
- [ ] **Step 2:** `pnpm --filter @jobhunt/web test -- facts` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/web test && pnpm --filter @jobhunt/web typecheck && pnpm --filter @jobhunt/web lint && pnpm --filter @jobhunt/web build` → PASS
- [ ] **Step 5:** Commit `feat(web): a page to keep evidence facts`

### Task 11: Web: the match panel

**Files:**

- Create: `apps/web/src/components/match-panel.tsx`, `apps/web/src/lib/match.ts`, `apps/web/src/lib/match.test.ts`
- Modify: `apps/web/src/lib/api/jobs.ts` (`matchJob(id)`), `apps/web/src/lib/extraction.ts` (`pollInterval` also polls while `matchStatus` is QUEUED or RUNNING), `apps/web/src/lib/extraction.test.ts`, `apps/web/src/components/job-detail.tsx` (render `<MatchPanel job={job.data} />` between `ExtractionPanel` and `JobChat`)

**Interfaces:**

- Produces:
  - `matchJob(id: string): Promise<Job>` (POST, 202)
  - `lib/match.ts`: `coverageText(match: JobMatch): string` → `4 of 6 required · 1 of 2 preferred` (omit the preferred part when its total is 0); `rejectedText(count: number): string | null` → the two exact strings in Global Constraints, `null` for 0
  - `MatchPanel({ job })`: title `Match with my facts`; Match / Re-match button (disabled unless the analysis is DONE); status badge like the analysis; failed → `matchError`; result: score, `coverageText`, one row per skill (✓ with fact chips and the reason, or ✗ `No evidence`), recommended projects, `rejectedText`, the stale note; a 400 from the button shows its message (with a link to `/facts` for `Add some facts about your projects first.`). Fact chips use `listFacts` (`FACTS_KEY`)

- [ ] **Step 1: Write failing tests**: `match.test.ts`: `coverageText with and without preferred skills`; `rejectedText for 0, 1 and 2`; `extraction.test.ts`: `polls while a match is queued or running`
- [ ] **Step 2:** `pnpm --filter @jobhunt/web test -- match extraction` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/web test && pnpm --filter @jobhunt/web typecheck && pnpm --filter @jobhunt/web lint && pnpm --filter @jobhunt/web build` → PASS
- [ ] **Step 5:** Commit `feat(web): match a job against my facts`

### Task 12: Web: citations in the chat

**Files:**

- Create: `apps/web/src/lib/citations.ts`, `apps/web/src/lib/citations.test.ts`, `apps/web/src/components/fact-chip.tsx`
- Modify: `apps/web/src/components/job-chat.tsx`, `apps/web/src/components/match-panel.tsx` (use `FactChip`)

**Interfaces:**

- Produces:
  - `type Segment = { type: 'text'; text: string } | { type: 'fact'; fact: Fact } | { type: 'unknown' } | { type: 'deleted' }`
  - `splitCitations(content: string, facts: ReadonlyMap<string, Fact>): Segment[]` — `[fact:<id>]` with a known id → `fact`; an id not in `facts` → `deleted`; `[fact:unknown]` → `unknown`; everything else (including a live `[F3]`) is text
  - `FactChip({ fact })`: project name; opening it shows the statement and source; `unknown` renders a red `No evidence` chip, `deleted` a grey `Deleted fact` chip
  - `JobChat` loads `listFacts` (`FACTS_KEY`) and renders saved assistant messages through `splitCitations`; the empty-chat hint stays the M4 text when the user has no facts, and becomes `Ask about this job. Answers about your experience cite your facts.` when they have some

- [ ] **Step 1: Write failing tests** in `citations.test.ts`: `splits text and known citations`; `an id the user no longer has is a deleted citation`; `unknown and live labels`
- [ ] **Step 2:** `pnpm --filter @jobhunt/web test -- citations` → FAIL
- [ ] **Step 3:** Implement
- [ ] **Step 4:** `pnpm --filter @jobhunt/web test && pnpm --filter @jobhunt/web typecheck && pnpm --filter @jobhunt/web lint && pnpm --filter @jobhunt/web build` → PASS
- [ ] **Step 5:** Commit `feat(web): show the chat's citations as fact chips`

### Task 13: README, real-model check

**Files:**

- Modify: `README.md` (status, a "How matching works" section with the label/check/score flow, API rows for facts and match, the e2e count, roadmap tick), `C:\Important_university\internship-doc\JobHunt-AI-Plan.md` (status lines only)

- [ ] **Step 1:** Make the changes
- [ ] **Step 2:** `pnpm codegen && pnpm format:check && pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e && pnpm build` → all exit 0
- [ ] **Step 3:** Manual check with `pnpm dev` and the real model, on a test account in the local database (invented facts for 2–3 projects; the real posts stay out of the repo):
  - `/facts`: add several facts in a row; edit; delete.
  - Match the real posts: each ✓ cites facts that really show the skill; gaps are real gaps; the score matches the coverage line; re-match after editing a fact clears the stale note.
  - Chat: "เขียน bullet resume ให้หน่อย" cites facts with chips that open; a question about a skill with no fact says there is no evidence.
  - A match queued during a chat waits for the chat, then runs.
- [ ] **Step 4:** `docker compose up --build -d`, then a match and a cited chat answer through `localhost:3000`
- [ ] **Step 5:** Commit `docs: M3 evidence facts and matching in the README`
