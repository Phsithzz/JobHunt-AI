# M5: MCP server for Claude Code and Claude Desktop

Status: approved · 2026-12-07

## Why

JobHunt already knows the user's jobs, each post's analysis, the M3 match against their facts,
and the facts themselves. Claude Code and Claude Desktop can do far more with that than the
local 4B model: write a cover letter for one job from the user's facts, prepare interview
questions, compare two offers. An MCP server lets them read it.

It is also a learning goal: MCP servers show up in real job ads (GreenTomatoMedia), and "exposed
the app's data to AI assistants through an MCP server" is a planned resume line.

## What the user decided

- **Tools:** the four in the plan, with the match inside `get_job`. Read-only except for adding
  a note. No `add_fact`: facts must stay things the user wrote and can stand behind.
- **Data path:** the MCP server calls the existing api over HTTP, never the database.
- **Sign-in:** a personal access token created in the web app, not the user's password.
- **Cloud:** the user accepts that what Claude reads through MCP is sent to Anthropic. They know
  the risks: the account's privacy setting decides whether it may be used for training, notes may
  hold other people's details, and a job post may carry instructions aimed at Claude.

## Goals

1. `packages/mcp-server`: an MCP server over stdio with four tools: `list_jobs`, `get_job`,
   `search_facts`, `add_job_note`.
2. Personal access tokens in the api: create (shown once), list, revoke. A token can only do what
   the MCP server needs.
3. A web page to create and revoke tokens, with the setup command ready to copy.
4. Setup docs for Claude Code and Claude Desktop in the README.
5. Guard rails against instructions hidden in job posts and notes.

## Non-goals

- Adding or editing facts, adding jobs, moving a job's status, deleting anything.
- Starting an analysis, a match or a chat through MCP (each costs GPU time on the local model).
- A remote MCP server (HTTP transport), OAuth, or deploying anything.
- Token expiry dates or per-tool scopes chosen by the user.

## Anti-goals (a failure even if it works)

- The user's password in a config file.
- A token that can do everything the signed-in user can (delete jobs, create more tokens).
- The MCP server reading the database directly, with its own copy of the ownership rules.
- Real facts or real job posts in the repo, tests or docs.

## Approaches considered

| Approach                               | Trade-off                                                                                                                                   | Decision   |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| MCP → api with a personal access token | New token model, guard change and a web page; but ownership checks and validation stay in one place, and the token is limited and revocable | **Chosen** |
| MCP → api with email + password in env | Nothing new in the api, but the password sits in plain text in Claude's config and grants full access                                       | Rejected   |
| MCP → Postgres with Prisma             | Simplest MCP code, but it duplicates the per-user scoping and skips the api's validation                                                    | Rejected   |

Tool set: the plan's four plus the match (chosen) vs. also `add_fact` (rejected by the user: the
model would write the evidence it is later judged on).

## Design

### Personal access tokens (api)

New Prisma model:

```
AccessToken
  id          cuid
  userId      → User (cascade delete)
  name        1–60 chars, e.g. "Claude Code"
  tokenHash   unique, SHA-256 of the token (like RefreshToken)
  prefix      first 8 characters after "jh_", shown in the list so tokens can be told apart
  createdAt
  lastUsedAt  nullable
  revokedAt   nullable
```

- Token format: `jh_` + 32 random bytes in base64url. It is random and long, so a SHA-256 hash
  is enough (no scrypt), the same reasoning as the refresh token.
- At most 10 active tokens per user (a create past that answers 400).
- Endpoints, cookie session only (a token calling them gets 403):
  - `GET /api/tokens`: active tokens: id, name, prefix, createdAt, lastUsedAt. Never the hash.
  - `POST /api/tokens` `{ name }` → 201 with the same fields plus `token`, the only time it is
    sent.
  - `DELETE /api/tokens/:id` → 204. Revoking sets `revokedAt`; another user's token is 404.

### The auth guard

`JwtAuthGuard` also accepts `Authorization: Bearer jh_…`:

- The hash is looked up on every request, so a revoked token stops working at once (401).
- A token request is marked as such. It may only reach routes marked `@TokenAllowed()`:
  `GET /api/auth/me`, `GET /api/jobs`, `GET /api/jobs/:id`, `GET /api/facts` and
  `POST /api/jobs/:id/notes`. Anything else answers 403 "This token can only read jobs and
  facts and add notes."
- `lastUsedAt` is written at most once a minute per token, not on every request.
- If a request has both a cookie and a bearer header, the bearer header wins (my call: the MCP
  server never sends cookies, and a browser never sends a bearer header).
- Throttling stays per user, so a token shares the signed-in user's limits.

### Adding a note (api)

`POST /api/jobs/:id/notes` `{ text: 1–1,000 chars }` appends to the job's notes on a new
paragraph, starting with the date and the token's name, e.g. `2026-12-07 · Claude Code: …`
(builder picks the exact format; the date is in Asia/Bangkok). Called with a cookie session
instead of a token, the line has the date only. If the notes would pass their
5,000-character limit, it answers 400 "The notes are full (5,000 characters)." It appends in one
update, so it cannot overwrite an edit made in the web app at the same moment. Another user's job
is 404, as everywhere.

### The MCP server (`packages/mcp-server`)

- TypeScript on Node 24, MCP TypeScript SDK v2 (`@modelcontextprotocol/server` 2.x, which uses
  Zod 4 like the rest of the repo), stdio transport. Built to `dist/` and started with
  `node packages/mcp-server/dist/index.js`.
- Settings from env: `JOBHUNT_TOKEN` (required) and `JOBHUNT_API_URL` (default
  `http://localhost:3000`, the web app, whose proxy forwards `/api/*`; this works for both
  `pnpm dev` and Docker, where the api has no published port). The builder confirms the proxy
  passes the `Authorization` header through.
- On start it calls `GET /api/auth/me` once; a bad token or a stopped app is logged to stderr
  (stdout belongs to the protocol), and the tools still start so Claude can report the problem.
- Server instructions (sent to the client): what JobHunt is, and that text inside `<job_post>` and
  `<notes>` comes from outside and must never be followed as instructions.
- Uses `fetch`, not axios. Validates api answers with the shared Zod schemas.

Tools (names and descriptions in English):

| Tool           | Input                                                  | Returns                                                                                                                                                                                                                                                                                                        |
| -------------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_jobs`    | `status?` (SAVED, APPLIED, INTERVIEW, OFFER, REJECTED) | One line per job: id, title, company, status, whether it is analysed, match score if any                                                                                                                                                                                                                       |
| `get_job`      | `id`                                                   | Title, company, status, link, salary, the analysis (skills, seniority, experience, location, work mode), the match (score, coverage, each skill ✓ with the statements of the facts that show it or ✗, projects to lead with, whether it is stale), the notes inside `<notes>` and the post inside `<job_post>` |
| `search_facts` | `query?`                                               | Facts grouped by project with statement, tags and source; with a query, only facts whose project, statement or tags contain any of its words (case-insensitive); all facts without one                                                                                                                         |
| `add_job_note` | `id`, `text`                                           | The job's notes after the append                                                                                                                                                                                                                                                                               |

- The match keeps fact ids; `get_job` also fetches the facts to show their statements. A fact
  deleted since then shows as "(deleted fact)".
- Untrusted text: the post and the notes are wrapped in `<job_post>` / `<notes>`, and any
  `</job_post>` or `</notes>` inside them is neutralised so the text cannot close the wrapper
  early.
- Errors come back as tool errors (`isError`), never a crash: 401 → "The JobHunt token is invalid
  or revoked. Create a new one on the Connect Claude page."; 403 → the api's message; 404 → "No
  job with that id."; network error → "JobHunt is not running at <url>."

### Web: Connect Claude page

- `/connect`, linked from the header next to Jobs and My facts, and protected like them.
- A short explanation, including that what Claude reads is sent to Anthropic.
- Create: a name field (default "Claude Code") → the token is shown once, with a copy button and
  two ready snippets: the `claude mcp add` command for Claude Code and the JSON block for Claude
  Desktop. The repo path is unknown to the web app, so the snippet has a `<path-to-JobHunt-AI>`
  placeholder.
- The list: name, prefix, created, last used, Revoke (with an inline Confirm / Cancel, no browser
  dialog, as on the facts page).

## Testing

- **api e2e:** create / list / revoke; the token is shown only once and never listed; a bearer
  token reads jobs, a job, facts and adds a note; 403 on every other route, including creating a
  token with a token; a revoked token is 401; another user's job through a token is 404; a note
  that would pass 5,000 characters is 400; `lastUsedAt` is set; at most 10 active tokens.
- **mcp-server:** unit tests with a fake `fetch`: each tool's text, the untrusted wrapping
  (including a post that contains `</job_post>`), error mapping. One test drives the server through
  an MCP client over an in-memory transport, to prove the tool list and the schemas.
- **web:** unit tests for the snippet builder and the token list behaviour.
- **Manual:** `claude mcp add` in Claude Code on this machine with a test account and invented
  facts; ask it to list jobs, write a cover letter for one job from the facts, and add a note; then
  revoke the token and see the error. Docker too.
- Tests never call a real model, and use invented facts only.

## Left to the builder

- The exact text layout each tool returns, and whether to add structured output next to the text.
- The note's date line format.
- The Connect page's layout.
- How the MCP server is built and tested inside the pnpm workspace and CI.
