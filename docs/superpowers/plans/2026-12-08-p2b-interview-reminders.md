# P2b Interview Reminders (FCM) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A job can hold an interview time, and the user's Android phone gets two reminders for it
(a day before and an hour before) through FCM, sent by the JobHunt api itself.

**Architecture:** The api stores `interviewAt` on the job and the phone's FCM token in a new
`DeviceToken` table. A reminder loop in the api (same `setInterval` pattern as the AI worker) finds
due reminders every minute and sends them through a `PushSender` interface whose real
implementation uses `firebase-admin`; tests use a fake. The web job form gets an interview field.
The Flutter app registers its token after sign-in, removes it on sign-out, shows the interview time,
and opens the job when a notification is tapped. Without Firebase files everything still runs, with
push off.

**Tech Stack:** NestJS 12 + Prisma + Zod (`@jobhunt/shared`), `firebase-admin` (api), Next.js
(web), Flutter 3.44.1 with `firebase_core` + `firebase_messaging` (app).

**Spec:** the Design section below. The user opted out of design questions on 2026-12-08 ("use the
defaults you choose"), so every decision there is Claude's call.

## Design (Claude's calls)

- **Interview time.** `Job.interviewAt` (nullable, UTC). Set or cleared in the web job form
  (edit mode, `datetime-local` in the browser's time zone). The app shows it, read-only. Changing it
  (to another time or to null) resets both reminder marks.
- **Two reminders per interview:**
  - _day_: due when `interviewAt − 24 h ≤ now < interviewAt − 1 h`; title
    `Interview on Wed 9 Dec, 10:00` (the time in `REMINDER_TIME_ZONE`, default `Asia/Bangkok`).
  - _hour_: due when `interviewAt − 1 h ≤ now < interviewAt`; title `Interview in 1 hour`.
  - body for both: `<job title> at <company>` (`<job title>` alone when there is no company; the
    title falls back to `Untitled job`, the web's wording).
  - data: `{ jobId, kind }` with `kind` `interview-day` or `interview-hour`.
  - Sent whatever the job's status (the user asked on 2026-12-08 for `OFFER` and `REJECTED` jobs
    to be reminded too).
- **Late or missed.** The api runs only on the user's computer. A reminder whose window is still
  open when the api comes back is sent late; a window that closed is skipped. Nothing is ever sent
  after the interview starts.
- **Delivery.** Every 60 s. Each reminder is marked sent (`remindedDayAt` / `remindedHourAt`) after
  the sender returns, or at once when the user has no registered phone. If the sender throws
  (Firebase unreachable), it stays unmarked and is retried next minute. Tokens FCM reports as gone
  are deleted. The mark is a conditional update on the `interviewAt` that was read, so a time
  changed during the send keeps its fresh reminders.
- **Phones.** `PUT /api/devices {token}` (upsert by token; a token moves to whoever registered it
  last; at most 10 per user, oldest dropped) and `DELETE /api/devices {token}` (only the caller's
  own; 204 either way). Cookie session only (not for access tokens).
- **Firebase credentials.** `FIREBASE_SERVICE_ACCOUNT_FILE` (path to the service-account JSON).
  Unset or empty: push is off, the api logs it once and does not start the reminder loop. Set but
  unreadable or not a service account: the api refuses to start (same rule as `validateEnv`). The
  file lives in `secrets/` (git-ignored); Docker mounts it read-only. Claude never opens it.
- **App.** `google-services.json` sits in `apps/mobile/android/app/` (git-ignored); the Google
  Services Gradle plugin is applied only when that file exists, so CI and a fresh clone build without
  it, with push off. After sign-in the app asks for notification permission (Android 13+), gets the
  token and registers it; on token refresh it registers again. Sign-out first sends
  `DELETE /api/devices` (best effort), then deletes the FCM token on the phone, so even an offline
  sign-out stops reminders. A notification that arrives while the app is open shows as a SnackBar
  with `Open`. Tapping a notification opens `/jobs/<id>`, after the session check (and after
  sign-in if the session had ended).
- **Not in P2b:** editing the interview time in the app, more reminder times or a per-job setting,
  local notification channels, iOS, Play Store.

## Global Constraints

- Branch `feat/p2b-fcm` from `main` at `f897de8`. One commit per task; Claude asks the user before
  each commit, merge and push. Never delete the branch after merging.
- Tests never reach Firebase, Google or a real model. The api uses a fake `PushSender` in tests;
  the app uses a fake `PushMessaging`.
- No real job posts or personal data in the repo; tests use invented jobs (`Flutter developer`,
  `Invented Co`).
- Secrets: `secrets/*` (except `secrets/.gitignore`) and `apps/mobile/android/app/google-services.json`
  are git-ignored. Claude never reads, prints or commits the service-account key. The user creates
  the Firebase project and downloads both files.
- No axios. HTTP in the web stays on the existing `lib/api` helpers.
- api: Zod schemas live in `@jobhunt/shared`; bodies are validated with `@Body({ schema })` as in
  `jobs.controller.ts`; errors keep the existing `BadRequestException([message])` style.
- app: the P2a layout rules hold (feature folders `data/domain/presentation`, use cases returning
  `Either<Failure, T>`, DI in `injection_container.dart`, `…Page`/`…View`, tests mirror `lib/`).
  New packages, exactly: `firebase_core`, `firebase_messaging` (added with `flutter pub add`).
- UI copy in English; times shown as `Wed 9 Dec, 10:00` (24-hour, no year) in both the web, the app
  and the notification.
- Checks before every commit: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:e2e` (api
  tasks), `pnpm format:check`; in `apps/mobile`: `flutter test`, `flutter analyze`,
  `dart format --output=none --set-exit-if-changed lib test`.

## Review Focus

1. **The computer was off; the api starts 30 minutes before the interview.** Expect only
   `Interview in 1 hour`, once; starting after the interview time sends nothing (Task 5:
   `late start sends only the hour reminder`, `nothing after the interview starts`).
2. **10:00 typed in the web form (Bangkok) is 10:00 everywhere.** The api stores 03:00Z, the
   notification says `10:00` and the app shows `10:00` (Task 2: round-trip test; Task 5:
   `Interview on Wed 9 Dec, 10:00` from `2026-12-09T03:00:00.000Z`; Task 6: `formatInterview`).
3. **The interview moves after the day reminder went out.** Expect fresh reminders for the new
   time; clearing the time cancels them (Task 1: `changing interviewAt resets the reminder marks`;
   Task 5: `a moved interview is reminded again`).
4. **The phone signs out, or another account signs in on it.** The first account's reminders must
   not reach it (Task 3: `registering a token another user had moves it`; Task 8: sign-out sends the
   DELETE then deletes the FCM token, even when the DELETE fails).
5. **Firebase is down or not set up.** A due reminder is retried, not lost, and the api keeps
   running; an app built without `google-services.json` signs in and works with push off (Task 5:
   `a failed send is retried next run`; Task 4: `no file means push is off`; Task 8:
   `push unavailable keeps the app working`).

---

### Task 1: `interviewAt` in the api

**Files:**

- Modify: `packages/shared/src/jobs.ts`, `packages/shared/src/jobs.test.ts`
- Modify: `apps/api/prisma/schema.prisma` (Job: `interviewAt DateTime?`, `remindedDayAt DateTime?`,
  `remindedHourAt DateTime?`, `@@index([interviewAt])`); new migration
  `pnpm --filter @jobhunt/api exec prisma migrate dev --name p2b_interview_at`
- Modify: `apps/api/src/jobs/job.mapper.ts`, `apps/api/src/jobs/job.mapper.spec.ts`,
  `apps/api/src/jobs/jobs.service.ts`
- Modify (add `interviewAt: null` to built jobs): `packages/mcp-server/src/testing/fixtures.ts`
- Test: `apps/api/test/jobs.e2e-spec.ts`
- Also: commit this plan file in this task.

**Interfaces:**

- Produces: `jobSchema.interviewAt: z.iso.datetime().nullable()`;
  `updateJobSchema.interviewAt: z.iso.datetime({ offset: true }).nullable().optional()`;
  Prisma fields `interviewAt`, `remindedDayAt`, `remindedHourAt` (the last two never leave the api).

- [ ] **Step 1: Write the failing tests**
  - shared: `updateJobSchema accepts an interview time and null` —
    `parse({ interviewAt: '2026-12-09T03:00:00.000Z' })` and `parse({ interviewAt: null })` succeed;
    `safeParse({ interviewAt: 'tomorrow' }).success === false`.
  - mapper spec: `interviewAt is sent as ISO` — a row with `interviewAt: new Date('2026-12-09T03:00:00Z')`
    maps to `'2026-12-09T03:00:00.000Z'`; the DTO has no `remindedDayAt` key.
  - e2e `jobs.e2e-spec.ts`:
    - `PATCH sets and clears the interview time` — PATCH `{ interviewAt: '2026-12-09T10:00:00+07:00' }`
      → body `interviewAt === '2026-12-09T03:00:00.000Z'`; PATCH `{ interviewAt: null }` → `null`.
    - `changing interviewAt resets the reminder marks` — set the time, set both marks directly with
      Prisma, PATCH a new time → both marks `null`; PATCH the same time again → marks untouched
      (the web form sends every field on each save, so saving the notes must not re-arm reminders).
- [ ] **Step 2: Run them and see them fail** (`pnpm --filter @jobhunt/shared test`,
      `pnpm --filter @jobhunt/api test -- job.mapper`, `pnpm test:e2e -- jobs`).
- [ ] **Step 3: Implement.** Schema fields as above; migration; mapper adds
      `interviewAt: job.interviewAt?.toISOString() ?? null`; `JobsService.update` converts
      `input.interviewAt` to `Date | null` and, when it differs from the stored value (compare
      `getTime()`, null-safe), also writes `remindedDayAt: null, remindedHourAt: null`.
- [ ] **Step 4: Run all checks** (Global Constraints list). Expected: all pass.
- [ ] **Step 5: Commit** `feat(api): interview time on a job` (plan file included).

### Task 2: interview field in the web app

**Files:**

- Create: `apps/web/src/lib/interview.ts`, `apps/web/src/lib/interview.test.ts`
- Modify: `apps/web/src/components/job-form.tsx` (edit mode only, after Status),
  `apps/web/src/components/job-board.tsx` (`JobCard` shows the time when set)

**Interfaces:**

- Produces: `toLocalInput(iso: string | null): string` (`''` for null, else `YYYY-MM-DDTHH:mm` in
  the browser's zone); `fromLocalInput(value: string): string | null` (`''` → `null`, else
  `new Date(value).toISOString()`); `formatInterview(iso: string): string` → `Wed 9 Dec, 10:00`
  in the browser's zone (`Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric',
month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })`, normalised to exactly
  that shape).

- [ ] **Step 1: Write the failing tests** (`interview.test.ts` starts with
      `process.env.TZ = 'Asia/Bangkok';` before any `Date` use; Node applies a changed `TZ` at once):
  - `fromLocalInput('2026-12-09T10:00') === '2026-12-09T03:00:00.000Z'`
  - `toLocalInput('2026-12-09T03:00:00.000Z') === '2026-12-09T10:00'`; `toLocalInput(null) === ''`
  - `fromLocalInput('') === null`
  - `formatInterview('2026-12-09T03:00:00.000Z') === 'Wed 9 Dec, 10:00'`
- [ ] **Step 2: Run and see them fail** (`pnpm --filter @jobhunt/web test -- interview`).
- [ ] **Step 3: Implement** the helpers; in `JobForm` edit mode add the field
      `field('interviewAt', 'Interview (optional)', <input name="interviewAt" type="datetime-local" defaultValue={toLocalInput(job.interviewAt)} … />)`,
      and `readForm` sends `interviewAt: fromLocalInput(text('interviewAt'))` when editing. `JobCard`
      adds a line `Interview <formatInterview(...)>` under the company when `job.interviewAt` is set.
- [ ] **Step 4: Run all checks.** Then by hand in `pnpm dev`: set 10:00 tomorrow, save, reload:
      the field and the card show 10:00.
- [ ] **Step 5: Commit** `feat(web): interview time on the job form and board`.

### Task 3: phones register with the api

**Files:**

- Create: `packages/shared/src/devices.ts` (+ export from `index.ts`), `packages/shared/src/devices.test.ts`
- Modify: `apps/api/prisma/schema.prisma` — `model DeviceToken { id String @id @default(cuid());
userId String; user User @relation(fields: [userId], references: [id], onDelete: Cascade);
token String @unique; createdAt DateTime @default(now()); lastSeenAt DateTime @updatedAt;
@@index([userId]) }` and `devices DeviceToken[]` on User; migration `p2b_device_tokens`
- Create: `apps/api/src/devices/devices.module.ts`, `devices.controller.ts`, `devices.service.ts`
- Modify: `apps/api/src/app.module.ts`, `apps/api/test/support/test-app.ts` (`resetDb` truncates
  `"DeviceToken"`)
- Test: `apps/api/test/devices.e2e-spec.ts`

**Interfaces:**

- Produces: `deviceTokenSchema = z.object({ token: z.string().trim().min(1).max(4096) })`,
  `type DeviceTokenInput`; `DevicesService.register(userId: string, token: string): Promise<void>`,
  `DevicesService.unregister(userId: string, token: string): Promise<void>`,
  `DevicesService.tokensFor(userId: string): Promise<string[]>`,
  `DevicesService.removeTokens(tokens: string[]): Promise<void>`; `DevicesModule` exports
  `DevicesService`. Routes `PUT /api/devices` → 204, `DELETE /api/devices` → 204.
- `MAX_DEVICES_PER_USER = 10` in `devices.service.ts`.

- [ ] **Step 1: Write the failing tests** (`devices.e2e-spec.ts`, invented tokens like `'fcm-token-a'`):
  - `a signed-in user registers a phone` — PUT `{ token: 'fcm-token-a' }` → 204; one row for alice.
  - `registering again keeps one row` — PUT twice → still one row.
  - `registering a token another user had moves it` — alice PUT, bob PUT same token → the row
    belongs to bob; alice has none.
  - `only the newest ten phones are kept` — eleven tokens → ten rows, `fcm-token-0` gone.
  - `unregister removes only your own token` — bob DELETE alice's token → 204, alice's row stays;
    alice DELETE → 204, row gone.
  - `signed out gets 401; an access token gets 403` (follow `access-token-auth.e2e-spec.ts`).
  - `an empty token is rejected` — PUT `{ token: '  ' }` → 400.
- [ ] **Step 2: Run and see them fail** (`pnpm test:e2e -- devices`).
- [ ] **Step 3: Implement.** `register`: `upsert` by token (set `userId`, touch `lastSeenAt`), then
      delete that user's rows beyond the newest ten by `lastSeenAt`. `unregister`: `deleteMany` where
      token and userId. Controller decorated like `JobsController` (no `@TokenAllowed()`),
      `@HttpCode(204)`.
- [ ] **Step 4: Run all checks.**
- [ ] **Step 5: Commit** `feat(api): phones register their push token`.

### Task 4: `PushSender` with Firebase behind it

**Files:**

- Create: `apps/api/src/push/push-sender.ts`, `apps/api/src/push/firebase-push-sender.ts`,
  `apps/api/src/push/firebase-push-sender.spec.ts`, `apps/api/src/push/push.module.ts`
- Modify: `apps/api/src/config/env.ts`, `apps/api/src/config/env.spec.ts`,
  `apps/api/.env.example`
- Modify: `apps/api/test/support/test-app.ts` (`createTestApp({ push })`, default `fakePush()`),
  add `fakePush()` there
- Add dependency: `pnpm --filter @jobhunt/api add firebase-admin`

**Interfaces:**

- Produces:
  ```ts
  export const PUSH_SENDER = Symbol('PUSH_SENDER');
  export interface PushMessage {
    title: string;
    body: string;
    data: Record<string, string>;
  }
  export interface PushSender {
    /** false when FIREBASE_SERVICE_ACCOUNT_FILE is not set. */
    readonly enabled: boolean;
    /** Resolves with the tokens FCM says are gone for good; throws when nothing could be sent. */
    send(tokens: string[], message: PushMessage): Promise<{ deadTokens: string[] }>;
  }
  ```
  `class FirebasePushSender implements PushSender` with
  `constructor(messaging: Pick<Messaging, 'sendEachForMulticast'>)` and
  `static fromFile(path: string): FirebasePushSender`; `const disabledPushSender: PushSender`.
  `fakePush(): PushSender & { sent: { tokens: string[]; message: PushMessage }[]; deadTokens: string[]; failNext: number }`.
- env: `FIREBASE_SERVICE_ACCOUNT_FILE` (optional, `''` treated as unset),
  `REMINDER_TIME_ZONE` (default `Asia/Bangkok`, must be accepted by `Intl.DateTimeFormat`),
  `REMINDER_WORKER` (`on`/`off`, default `on`).

- [ ] **Step 1: Write the failing tests** (`firebase-push-sender.spec.ts`, `env.spec.ts`):
  - `sends one multicast with the message` — a fake `sendEachForMulticast` receives
    `{ tokens, notification: { title, body }, data, android: { priority: 'high' } }`.
  - `reports unregistered and invalid tokens as dead` — responses with error codes
    `messaging/registration-token-not-registered` and `messaging/invalid-registration-token` →
    those two tokens; a `messaging/internal-error` token is not dead.
  - `a thrown send rejects` — the fake throws → `send` rejects.
  - `fromFile rejects a missing file and a file that is not a service account` — temp files; the
    error names the variable, not the file's content.
  - env: `no file means push is off` — `''` and absent both validate to `undefined`;
    `REMINDER_TIME_ZONE: 'Mars/Base'` fails validation.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** `fromFile` reads and parses the JSON, checks `type === 'service_account'`
      and that `project_id`, `client_email`, `private_key` are strings, then
      `initializeApp({ credential: cert(json) }, 'jobhunt-push')` and `getMessaging(app)`. Never log the
      JSON. `PushModule` provides `PUSH_SENDER` with a factory: unset → `disabledPushSender`, set →
      `FirebasePushSender.fromFile(path)` (throws on bad file, so the app does not start).
      `disabledPushSender.send` throws `Error('Push is off')`.
- [ ] **Step 4: Run all checks.**
- [ ] **Step 5: Commit** `feat(api): push sender with firebase-admin behind an interface`.

### Task 5: the reminder loop, Docker and docs

**Files:**

- Create: `apps/api/src/reminders/reminder-text.ts`, `reminder-text.spec.ts`,
  `apps/api/src/reminders/reminder.worker.ts`, `apps/api/src/reminders/reminders.module.ts`
- Modify: `apps/api/src/app.module.ts`, `apps/api/test/support/setup-env.ts`
  (`REMINDER_WORKER = 'off'`)
- Test: `apps/api/test/reminders.e2e-spec.ts`
- Create: `secrets/.gitignore` (`*` then `!.gitignore`)
- Modify: `docker-compose.yml` (api: `FIREBASE_SERVICE_ACCOUNT_FILE: ${FIREBASE_SERVICE_ACCOUNT_FILE:-}`,
  `REMINDER_TIME_ZONE: ${REMINDER_TIME_ZONE:-Asia/Bangkok}`, `REMINDER_WORKER: 'on'`, volume
  `./secrets:/run/secrets/jobhunt:ro`), `README.md` (a `### Interview reminders` part in the mobile
  section: what the user creates in Firebase, where each file goes, the two env lines)

**Interfaces:**

- Consumes: `PUSH_SENDER`, `PushMessage` (Task 4); `DevicesService.tokensFor/removeTokens` (Task 3);
  Prisma fields from Task 1.
- Produces: `type ReminderKind = 'day' | 'hour'`;
  `dueReminder(job: { interviewAt: Date; remindedDayAt: Date | null; remindedHourAt: Date | null }, now: Date): ReminderKind | null`;
  `reminderMessage(job: { id: string; title: string | null; company: string | null; interviewAt: Date }, kind: ReminderKind, timeZone: string): PushMessage`;
  `ReminderWorker.runOnce(now?: Date): Promise<number>` (reminders handled).
- `REMINDER_POLL_MS = 60_000`.

- [ ] **Step 1: Write the failing tests.**
  - `reminder-text.spec.ts`:
    - `dueReminder`: 25 h before → `null`; 23 h before → `'day'`; 59 min before → `'hour'`;
      at the interview time → `null`; day already sent and 23 h before → `null`; hour window with
      day not sent → `'hour'`.
    - `reminderMessage` for `interviewAt = 2026-12-09T03:00:00.000Z`, `Asia/Bangkok`:
      day → `{ title: 'Interview on Wed 9 Dec, 10:00', body: 'Flutter developer at Invented Co', data: { jobId, kind: 'interview-day' } }`;
      hour → title `'Interview in 1 hour'`, `kind: 'interview-hour'`; no company → body
      `'Flutter developer'`; no title → `'Untitled job at Invented Co'`.
  - `reminders.e2e-spec.ts` (fake push from `createTestApp`, `runOnce(now)` with fixed dates):
    - `sends the day reminder to every phone of the owner, once` — two tokens; second `runOnce`
      sends nothing.
    - `late start sends only the hour reminder` — now = interview − 30 min, nothing sent before.
    - `nothing after the interview starts`.
    - `a moved interview is reminded again` — after the day reminder, PATCH a new time 23 h ahead
      of `now` → sent again.
    - `a failed send is retried next run` — `failNext = 1` → nothing marked; next run sends.
    - `dead tokens are removed` — fake reports `fcm-token-a` dead → its row is gone.
    - `no phone marks the reminder without sending`.
    - `other users' jobs are left alone`.
    - `a rejected job is still reminded` — status `REJECTED`, 23 h ahead → the day reminder is sent.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** The worker follows `AiWorker` (bootstrap starts `setInterval` unless
      `REMINDER_WORKER` is `off` or the sender is disabled, in which case it logs
      `Push is off: FIREBASE_SERVICE_ACCOUNT_FILE is not set` once; shutdown clears it; one run at a
      time). `runOnce(now)` selects jobs with `interviewAt` in `(now, now + 24h]` (index from Task 1),
      applies `dueReminder`, sends, then marks with
      `updateMany({ where: { id, interviewAt, remindedXAt: null }, data: { remindedXAt: now } })`;
      a thrown send is logged (`warn`, no token values) and skipped.
- [ ] **Step 4: Run all checks**, then `docker compose up -d --build` without the env set: the api
      log says push is off and `/api/health` is ok.
- [ ] **Step 5: Commit** `feat(api): interview reminders a day and an hour before`.

### Task 6: the interview time in the app

**Files:**

- Modify: `apps/mobile/lib/features/jobs/domain/entities/job.dart` (`final DateTime? interviewAt`,
  kept by `copyWith`), `data/models/job_model.dart`, `presentation/utils/job_text.dart`,
  `presentation/widgets/job_card.dart`, `presentation/pages/job_detail_page.dart`
- Modify: `apps/mobile/test/support/fixtures.dart` (`'interviewAt': null`)
- Test: `test/features/jobs/data/models/job_model_test.dart`,
  `test/features/jobs/presentation/utils/job_text_test.dart`,
  `test/features/jobs/presentation/pages/board_page_test.dart`,
  `test/features/jobs/presentation/pages/job_detail_page_test.dart`

**Interfaces:**

- Produces: `Job.interviewAt`; `String formatInterview(DateTime at)` → `Wed 9 Dec, 10:00` in the
  phone's local time.

- [ ] **Step 1: Write the failing tests:** model reads `'2026-12-09T03:00:00.000Z'` into a UTC
      `DateTime`; `formatInterview(DateTime(2026, 12, 9, 10))` is `'Wed 9 Dec, 10:00'` and
      `formatInterview(DateTime(2026, 12, 9, 9, 5))` is `'Wed 9 Dec, 09:05'`; the board card and the
      job page show `Interview Wed 9 Dec, 10:00` for a job with that local time, and nothing when null.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement** (`at.toLocal()` inside `formatInterview`; no `intl` package).
- [ ] **Step 4: Run the mobile checks.**
- [ ] **Step 5: Commit** `feat(mobile): show the interview time`.

### Task 7: phone registration plumbing in the app

**Files:**

- Add packages: `flutter pub add firebase_core firebase_messaging`
- Modify: `apps/mobile/android/settings.gradle.kts` (declare
  `id("com.google.gms.google-services") version "<latest 4.x>" apply false`),
  `apps/mobile/android/app/build.gradle.kts` (apply it only
  `if (file("google-services.json").exists())`), `apps/mobile/.gitignore`
  (`/android/app/google-services.json`)
- Create: `lib/core/push/push_messaging.dart`, `lib/core/push/firebase_push_messaging.dart`
- Modify: `lib/core/constants/api_constants.dart` (`ApiPaths.devices = '/api/devices'`)
- Create: `lib/features/notifications/domain/repositories/devices_repository.dart`,
  `domain/usecases/register_device.dart`, `domain/usecases/unregister_this_device.dart`,
  `data/datasources/devices_remote_data_source.dart`, `data/repositories/devices_repository_impl.dart`
- Create: `test/support/fake_push_messaging.dart`; tests mirroring each new `lib` file except
  `firebase_push_messaging.dart`

**Interfaces:**

- Produces:

  ```dart
  class PushNotice extends Equatable { final String title; final String body; final String? jobId; }
  abstract interface class PushMessaging {
    /// Starts Firebase. false when the app was built without google-services.json.
    Future<bool> start();
    Future<bool> requestPermission();
    /// null when push is off or the phone has no token yet.
    Future<String?> token();
    Stream<String> get tokenRefreshes;
    Stream<PushNotice> get foregroundNotices;
    /// Job ids from tapped notifications, including the one that launched the app.
    Stream<String> get openedJobs;
    Future<void> deleteToken();
  }
  ```

  `DevicesRepository { Future<Either<Failure, void>> register(String token); Future<Either<Failure, void>> unregister(String token); }`;
  `RegisterDevice implements UseCase<void, DeviceParams>` (`DeviceParams(token)`);
  `UnregisterThisDevice implements UseCase<void, NoParams>` — reads `PushMessaging.token()`, sends
  `unregister` when there is one (its failure ignored), then always calls `deleteToken()`; returns
  `Right(null)`.
  `FakePushMessaging implements PushMessaging` with `available`, `granted`, `currentToken`,
  `deleted` and `StreamController`s to drive the three streams.

- [ ] **Step 1: Write the failing tests:** data source PUT/DELETE `/api/devices` with
      `{"token": "fcm-token-a"}` (MockClient); repository `Right`/`Left(failureFrom)`;
      `RegisterDevice` passes the token; `UnregisterThisDevice`: with a token → unregister then
      `deleted == true`; the DELETE failing → still `deleted == true` and `Right(null)`; no token →
      no api call, `deleted == true`.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** `FirebasePushMessaging.start()` wraps `Firebase.initializeApp()` in
      `try/catch` (returns false on failure); `openedJobs` merges `getInitialMessage()` (once) and
      `FirebaseMessaging.onMessageOpenedApp`, reading `message.data['jobId']`; `foregroundNotices` maps
      `FirebaseMessaging.onMessage` (`notification.title/body`). Gradle as listed.
- [ ] **Step 4: Run the mobile checks** and `flutter build apk --debug` without
      `google-services.json`: it builds.
- [ ] **Step 5: Commit** `feat(mobile): register the phone for push`.

### Task 8: push in the running app

**Files:**

- Create: `lib/features/notifications/presentation/bloc/push_cubit.dart`, `push_state.dart` (part)
- Modify: `lib/features/auth/presentation/bloc/auth_bloc.dart` (takes `UnregisterThisDevice`;
  `_onLogoutRequested` awaits it before `_logout`), `lib/core/di/injection_container.dart`,
  `lib/app.dart`, `lib/main.dart`
- Test: `test/features/notifications/presentation/bloc/push_cubit_test.dart`,
  `test/features/auth/presentation/bloc/auth_bloc_test.dart`, `test/core/router/app_router_test.dart`

**Interfaces:**

- Consumes: Task 7 types.
- Produces: `PushCubit({required PushMessaging messaging, required RegisterDevice registerDevice})`
  with `Future<void> start()` (once, in `main`), `Future<void> signedIn()`, `void signedOut()`,
  `void noticeShown()`, `void jobOpened()`; `PushState { bool available; PushNotice? notice; String? openJobId }`.
  DI: `initDependencies` registers `PushMessaging` → `FirebasePushMessaging`,
  `DevicesRemoteDataSource` and `DevicesRepository`; `registerUseCasesAndBlocs` registers
  `RegisterDevice`, `UnregisterThisDevice` and `PushCubit` (lazy singleton, `dispose: close`), and
  passes `UnregisterThisDevice` to `AuthBloc`. Tests register a mocked `DevicesRepository` and a
  `FakePushMessaging` before calling `registerUseCasesAndBlocs()`; every existing `AuthBloc(...)`
  in tests gets the new argument.

- [ ] **Step 1: Write the failing tests.**
  - cubit: `signed in: asks permission, then registers the token`; `a refreshed token is
registered while signed in, not after signedOut`; `push unavailable keeps the app working`
    (`start()` false → `signedIn()` makes no calls, state `available: false`); `a notice in the
foreground is shown once` (state `notice`, then `noticeShown()` clears it); `a tapped
notification opens its job` (`openJobId`, cleared by `jobOpened()`); a denied permission does
    not register.
  - auth bloc: `sign out unregisters the phone first` (verify order: `UnregisterThisDevice` before
    `Logout`).
  - router (whole app with fakes): `tapping a notification opens the job` (signed in, push
    `openedJobs` emits `job-1` → `JobDetailView`); `a notification that launched the app opens the
job after the session check` (emit before `AuthStarted` resolves); `a notice in the foreground
shows a SnackBar with Open` (tap Open → job page).
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement.** `main.dart` calls `sl<PushCubit>().start()` (not awaited by
      `runApp`). `JobHuntApp` wraps the router in a `MultiBlocListener`: on `AuthBloc` becoming
      `authenticated` → `push.signedIn()` and, if `push.state.openJobId` is set, `router.go(Routes.job(id))`
      then `jobOpened()`; on `unauthenticated` → `push.signedOut()`; on a new `openJobId` while
      authenticated → go there; on a new `notice` → `SnackBar(content: Text('${notice.title}: ${notice.body}'), action: SnackBarAction(label: 'Open', …))`
      through a `scaffoldMessengerKey`, then `noticeShown()`.
- [ ] **Step 4: Run the mobile checks.**
- [ ] **Step 5: Commit** `feat(mobile): reminders open the job; sign-out stops them`.

### Task 9: the real thing, end to end

Needs the user: they create the Firebase project and download the two files. Claude does not
create Firebase resources, does not type the user's password, and never opens the key.

- [ ] **Step 1: The user** creates a Firebase project (free Spark plan), adds an Android app with
      package `com.phsithzz.jobhunt_mobile`, saves `google-services.json` to
      `apps/mobile/android/app/`, creates a service-account key (Project settings → Service accounts →
      Generate new private key) and saves it as `secrets/firebase-service-account.json`, then adds
      `FIREBASE_SERVICE_ACCOUNT_FILE=/run/secrets/jobhunt/firebase-service-account.json` to the root
      `.env`.
- [ ] **Step 2:** `git status` shows neither file. `docker compose up -d --build`; the api log has
      no `Push is off` line.
- [ ] **Step 3:** run the app on the Pixel_7 emulator; the user signs in and allows notifications;
      `DeviceToken` has one row (count only, never print the token).
- [ ] **Step 4:** in the web, set an invented job's interview to 1 h 5 min from now: within a minute
      the phone shows `Interview on <day>, <time>`; about 5 minutes later `Interview in 1 hour`. Tap it:
      the app opens that job. Repeat with the app in the foreground: SnackBar with `Open`.
- [ ] **Step 5:** sign out in the app; the row is gone; move the interview again: nothing arrives.
- [ ] **Step 6:** update `README.md` if anything differed; commit `docs: interview reminders end to end`
      if there were changes. Record what was checked in the ledger.

### Task 10: explainer docs (outside the repo, not committed)

- [ ] Add a P2b part to `C:\Important_university\internship-doc\JobHunt-AI-explained\mobile.md`
      (`PushMessaging`, `PushCubit`, the sign-out order, why the Gradle plugin is conditional, how a
      tapped notification reaches `/jobs/<id>`) and to `backend.md` (`DeviceToken`, `PushSender`,
      `ReminderWorker` windows and marks, why missed windows are skipped). Thai prose, English names,
      snippets copied from the code; check every name with grep.
- [ ] Update the P2 status lines in `C:\Important_university\internship-doc\JobHunt-AI-Plan.md`.
