# P2a Mobile App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An Android app (Flutter, flutter_bloc, Clean Architecture) where the user signs in to
their own JobHunt, sees their jobs by status, moves a job to another status, and reads a job's AI
analysis and match; plus a Thai guide that teaches the user to build the same structure alone.

**Architecture:** `apps/mobile` follows the full Clean Architecture layout of the user's Ninja
Signal app: `core/` (network, errors, use-case base, DI, router) and
`features/<name>/{data/{datasources,models,repositories},domain/{entities,repositories,usecases},presentation/{bloc,pages,widgets,utils}}`.
Repositories return `Either<Failure, T>` (dartz); blocs call use cases; get_it wires everything.
The app calls the same api as the web app, through the web app's `/api/*` proxy, with the api's
own cookie session: it keeps `access_token` and `refresh_token` from `Set-Cookie` in secure
storage, sends them back as a `Cookie` header, and refreshes once on a 401, like
`apps/web/src/lib/api/browser.ts`. The api is not changed by this plan.

**Tech Stack:** Flutter 3.44.1 / Dart 3.12.1, flutter_bloc 9, equatable, go_router, get_it,
dartz, `package:http` 1.6, flutter_secure_storage; tests with flutter_test, bloc_test, mocktail
and `package:http/testing.dart` (`MockClient`).

**Spec:** there is no separate design doc: the user chose to go straight from
`internship-doc/JobHunt-AI-Plan.md` §10 (outside this repo), "Phase 2: Flutter app". The
decisions made in the conversation of 2026-12-08 are written down in Global Constraints. §10 also
asks for FCM interview reminders sent from the server; they need api changes and a Firebase
project, so they are a separate plan (P2b) once this app works.

## Global Constraints

- The app lives in `apps/mobile`. Created with
  `flutter create --org com.phsithzz --project-name jobhunt_mobile --platforms android apps/mobile`.
  Android only; nothing is published to the Play Store.
- Layout (the user asked for every layer, as in Ninja Signal):
  - `lib/core/constants/api_constants.dart`, `core/network/`, `core/errors/failures.dart`,
    `core/usecase/usecase.dart`, `core/di/injection_container.dart`, `core/router/app_router.dart`
  - per feature: `data/datasources/<f>_remote_data_source.dart` (abstract class +
    `…Impl`, talks to `ApiClient`, returns models, throws `ApiException`),
    `data/models/<x>_model.dart` (`XModel extends X` with `factory XModel.fromJson(Object? json)`),
    `data/repositories/<f>_repository_impl.dart` (catches, returns `Left(failureFrom(e))`),
    `domain/entities/`, `domain/repositories/<f>_repository.dart` (abstract,
    `Future<Either<Failure, T>>`), `domain/usecases/<verb_noun>.dart` (one class per file),
    `presentation/bloc/…`, `presentation/pages/…`, `presentation/widgets/…`, `presentation/utils/…`
  - presentation imports domain only; domain imports nothing from data or Flutter widgets
  - tests mirror `lib/` under `test/`
- Use cases: `abstract class UseCase<T, Params> { Future<Either<Failure, T>> call(Params params); }`
  and `class NoParams extends Equatable`. A use case with arguments takes a `…Params` class
  (Equatable) declared in the same file.
- DI: `final sl = GetIt.instance;` `Future<void> initDependencies()` registers the outside world
  (`http.Client`, `SessionStore`, `ApiClient`), data sources and repositories, then calls
  `void registerUseCasesAndBlocs()`, which registers use cases (lazy singletons), `AuthBloc` (lazy
  singleton), `BoardBloc` (factory) and `JobDetailCubit` (`registerFactoryParam` with the job id).
  Tests register mocked repositories in `sl` and call `registerUseCasesAndBlocs()`.
- Pages get their bloc from `sl` in a thin `…Page` widget and draw it in a `…View` widget that
  reads the bloc from context; widget tests pump the `…View` under `BlocProvider.value`.
- Dependencies, exactly: `flutter_bloc`, `equatable`, `go_router`, `get_it`, `dartz`, `http`
  (^1.6.0, for `headersSplitValues`), `flutter_secure_storage`; dev: `bloc_test`, `mocktail`.
  Added with `flutter pub add`. No dio, no code generation (`json_serializable`, `freezed`,
  `build_runner`), no `intl`, no `url_launcher`.
- JSON is parsed by hand with Dart 3 patterns in the models; a value of the wrong type or an
  unknown enum value throws `FormatException`, which `ApiClient` turns into
  `ApiException(ApiErrorKind.invalidResponse, 'The server sent an unexpected response.')`.
- Base URL: `const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:3000');`
  in `api_constants.dart` (the Android emulator's address for the computer's port 3000, where the
  web app proxies `/api/*`). Every request goes to `$apiUrl/api/…`.
- Session: the cookies `access_token` and `refresh_token`, stored as a JSON map (name → value) in
  flutter_secure_storage under the key `jobhunt.session`, sent as one `Cookie: a=…; b=…` header.
  A `Set-Cookie` with `Max-Age<=0` or an `Expires` in the past deletes that cookie.
- Refresh: on a 401 from any path except `/api/auth/login`, `/api/auth/refresh` and
  `/api/auth/logout`, `POST /api/auth/refresh` **once** (concurrent 401s share one refresh), then
  retry the request once. With no `refresh_token` in the jar there is no refresh: the 401 is thrown
  as is (a first launch must not say the session ended). Only a 401 from the refresh ends the
  session (clears cookies, fires `sessionExpired`); a 429, 5xx, timeout or network error from the
  refresh is thrown as is and keeps the session. (`/api/auth/me` does refresh: unlike the web app,
  the app calls it on start with an access cookie that has usually expired.)
- Each request times out after 10 seconds. Response bodies are decoded as UTF-8 from the bytes,
  whatever the `content-type` charset says.
- `ApiException.message`, exactly: no connection `Could not reach JobHunt at <apiUrl>.`; timeout
  `The server took too long to answer.`; HTTP error: the api's `message` (a string, or the first
  item of a list), and without one 5xx → `The server is not responding. Please try again.`, other
  → `Request failed (<status>)`.
- Failures (`core/errors/failures.dart`; `abstract class Failure extends Equatable { final String message; final int? statusCode; }`),
  made by `Failure failureFrom(Object error)`:
  - `ApiException` network or timeout → `NetworkFailure(message)`
  - HTTP 401 → `AuthFailure(message)`; 404 → `NotFoundFailure(message)`;
    429 → `RateLimitFailure()` with message `Too many attempts. Try again in a minute.`;
    any other status → `ServerFailure(message, statusCode: status)`
  - invalid response → `ServerFailure('The server sent an unexpected response.')`
  - anything else → `ServerFailure('Something went wrong. Please try again.')`
    The UI shows `failure.message`.
- In scope: sign in, sign out, the board (five status tabs), moving a job, a read-only job page
  (status can be changed there too). Not in scope: register, creating or editing jobs, running an
  analysis or a match, chat, editing facts, FCM (plan P2b), iOS.
- Copy (English, like the web app), exactly:
  - app title `JobHunt AI`
  - login: title `Sign in`, fields `Email` and `Password`, button `Sign in` (while waiting
    `Signing in…`), field errors `Enter a valid email address`, `Enter your password`,
    `Use at most 128 characters`, footer `No account yet? Create one in the web app.`
  - splash when offline: the failure's message, then
    `Start JobHunt on your computer (docker compose up), then try again.` and a `Try again`
    button; while checking: a progress indicator only
  - session ended: `Your session ended. Sign in again.` (shown on the login page)
  - board: app bar `Your jobs`, action tooltip `Sign out`, tabs `Saved (n)`, `Applied (n)`,
    `Interview (n)`, `Offer (n)`, `Rejected (n)`, empty tab `No jobs`, failed first load: the
    message and `Try again`, card menu tooltip `Move`, menu items `Move to <Status>`
  - card title: the title, else `Analysing…` while the analysis is queued or running, else
    `Untitled job`
  - badges: `Queued`; running `Analysing` / `Matching`; failed `Analysis failed` / `Match failed`
  - job page: sections `AI analysis`, `Match with my facts`, `Notes`, `Job post`; labels `Status`,
    `Applied on <date>`, `Required skills`, `Preferred skills`, `Experience`, `Salary`,
    `Location`, `Work mode`, `Seniority`, `Employment`; not analysed
    `Not analysed yet. Analyse it in the web app.`; analysis stale
    `The post changed after this analysis.`; not matched `Not matched yet. Run Match in the web app.`;
    match stale `Your facts or the post analysis changed since this match.`; a skill without
    evidence `No evidence`; `Lead with: <Project> (n skills)`; rejected citations as
    `apps/web/src/lib/match.ts` `rejectedText`; a cited fact that is gone `Deleted fact`; a fact
    chip opens a dialog with the project, the statement and `Source: <source>`; not found
    `Job not found.`
  - formatting as the web helpers: `jobTitle`, `formatExperience`, `formatSalary`
    (`apps/web/src/lib/extraction.ts`), `coverageText` (`apps/web/src/lib/match.ts`); the job's
    own salary as `25,000–35,000 THB / month`; dates as local `YYYY-MM-DD`
- Tests never touch a network and hold only invented data (no real job posts or facts).
- `dart format` and `flutter analyze` (the template's `flutter_lints`) are clean. Prettier does not
  check `apps/mobile` (added to `.prettierignore`).
- The guide (Task 10) is Thai prose with code, file and class names in English, saved outside the
  repo in `C:\Important_university\internship-doc\JobHunt-AI-explained\mobile.md`, and is written
  from the finished code.
- Branch `feat/p2-mobile`. The user approved a commit at the end of each task; merge and push
  each need their own approval; never delete the branch. Commit messages end with
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **The computer is off when the app opens with a saved session.** Expect the offline splash
   with `Try again`, and the saved cookies kept (Task 2: network error leaves the store; Task 5:
   `NetworkFailure` on start → `AuthStatus.offline`).
2. **The app is reopened after 15 minutes or after 7 days.** After 15 minutes `GET /api/auth/me`
   gets a 401, refreshes and goes on signed in; after 7 days the refresh gets a 401 and the login
   page shows (Task 2: refresh for `/api/auth/me`; Task 5: start with an ended session).
3. **Express sends two `Set-Cookie` lines whose `Expires` contains a comma**
   (`Expires=Tue, 08 Dec 2026 12:49:56 GMT`). Expect both cookies kept with the right values
   (Task 1 and Task 2).
4. **Two jobs moved quickly, the second move fails.** Expect only the second card to go back to
   its old tab, with the error shown; the first stays moved (Task 7).
5. **Thai titles and skills from a response without a charset.** Expect them shown as Thai, not
   mojibake, because `package:http` falls back to Latin-1 for `response.body` (Task 2).

---

### Task 1: Scaffold `apps/mobile`, the cookie jar, and CI

**Files:**

- Create: `apps/mobile/` (from `flutter create`), then replace `lib/main.dart` with a placeholder
  `MaterialApp(title: 'JobHunt AI')` and delete `test/widget_test.dart`
- Create: `apps/mobile/lib/core/network/cookie_jar.dart`
- Modify: `apps/mobile/android/app/src/debug/AndroidManifest.xml` (add
  `android:usesCleartextTraffic="true"` to `<application>`: the api is plain HTTP on the computer)
- Modify: `.prettierignore` (add `apps/mobile`), `.github/workflows/ci.yml` (new job `mobile`)
- Test: `apps/mobile/test/core/network/cookie_jar_test.dart`

**Interfaces:**

- Produces: `class CookieJar { CookieJar([Map<String, String> cookies = const {}]); Map<String, String> get cookies; String? get header; bool apply(List<String> setCookieLines, {required DateTime now}); void clear(); }`
  — `cookies` is an unmodifiable copy; `header` is `name=value` pairs joined by `; `, or `null`
  when empty; `apply` returns whether anything changed.

- [ ] **Step 1: Create the app and add the dependencies**

Run from the repo root: the `flutter create` command, then in `apps/mobile`:
`flutter pub add flutter_bloc equatable go_router get_it dartz http flutter_secure_storage` and
`flutter pub add --dev bloc_test mocktail`.
Expected: `flutter pub get` succeeds; `pubspec.yaml` lists exactly these packages.

- [ ] **Step 2: Write the failing tests** in `cookie_jar_test.dart`:

```dart
const access = 'access_token=jwt.a.b; Max-Age=900; Path=/; Expires=Tue, 08 Dec 2026 12:49:56 GMT; HttpOnly; SameSite=Lax';
const refresh = 'refresh_token=r1; Max-Age=604800; Path=/; Expires=Tue, 15 Dec 2026 12:34:56 GMT; HttpOnly; SameSite=Lax';
final now = DateTime.utc(2026, 12, 8, 12, 34, 56);

test('keeps name and value, ignores the attributes', () {
  final jar = CookieJar();
  expect(jar.apply([access, refresh], now: now), isTrue);
  expect(jar.cookies, {'access_token': 'jwt.a.b', 'refresh_token': 'r1'});
  expect(jar.header, 'access_token=jwt.a.b; refresh_token=r1');
});
test('an Expires in the past deletes the cookie', () {
  final jar = CookieJar({'access_token': 'old', 'refresh_token': 'r1'});
  jar.apply(['access_token=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT'], now: now);
  expect(jar.cookies, {'refresh_token': 'r1'});
});
test('Max-Age=0 deletes the cookie', ...);            // 'refresh_token=; Max-Age=0; Path=/'
test('a value replaces the old one', ...);            // apply 'refresh_token=r2' → r2
test('same values report no change', ...);            // second apply of [access] → false
test('header is null when empty', () => expect(CookieJar().header, isNull));
test('a line without "=" is ignored', ...);           // 'garbage' → cookies unchanged, false
```

- [ ] **Step 3: Run them to see them fail**

Run: `flutter test test/core/network/cookie_jar_test.dart` (in `apps/mobile`)
Expected: FAIL, `CookieJar` is not defined.

- [ ] **Step 4: Implement `CookieJar`** in `lib/core/network/cookie_jar.dart`

The same rules as `applySetCookies` in `apps/web/src/lib/session.ts`. Parse `Expires` with
`HttpDate.parse` from `dart:io`; a date it cannot parse does not delete.

- [ ] **Step 5: Run the tests**

Run: `flutter test test/core/network/cookie_jar_test.dart`
Expected: PASS (7 tests).

- [ ] **Step 6: Add the CI job and the prettier ignore**

New job in `.github/workflows/ci.yml`, next to `check`:

```yaml
mobile:
  runs-on: ubuntu-latest
  defaults:
    run:
      working-directory: apps/mobile
  steps:
    - uses: actions/checkout@v5
    - uses: subosito/flutter-action@v2
      with:
        flutter-version: 3.44.1
        channel: stable
        cache: true
    - run: flutter pub get
    - run: dart format --output=none --set-exit-if-changed lib test
    - run: flutter analyze
    - run: flutter test
```

Run at the root: `pnpm format:check`. Expected: passes (nothing under `apps/mobile` is checked).
Run in `apps/mobile`: `dart format --output=none --set-exit-if-changed lib test && flutter analyze`.
Expected: no changes, `No issues found!`.

- [ ] **Step 7: Commit**

```bash
git add .prettierignore .github/workflows/ci.yml apps/mobile docs/superpowers/plans/2026-12-08-p2a-mobile-app.md
git commit -m "feat(mobile): scaffold the Flutter app with a cookie jar and a CI job"
```

---

### Task 2: `ApiClient` with the cookie session and refresh once

**Files:**

- Create: `apps/mobile/lib/core/constants/api_constants.dart` (`apiUrl`)
- Create: `apps/mobile/lib/core/network/api_exception.dart`, `session_store.dart`, `api_client.dart`
- Create: `apps/mobile/test/support/memory_session_store.dart`
- Test: `apps/mobile/test/core/network/api_client_test.dart`

**Interfaces:**

- Consumes: `CookieJar` (Task 1).
- Produces:
  - `enum ApiErrorKind { http, network, timeout, invalidResponse }`
  - `class ApiException implements Exception { const ApiException(this.kind, this.message, {this.status = 0}); final ApiErrorKind kind; final String message; final int status; }`
  - `String messageFrom(Object? body, int status)`
  - `abstract interface class SessionStore { Future<Map<String, String>> read(); Future<void> write(Map<String, String> cookies); Future<void> clear(); }`,
    `class SecureSessionStore implements SessionStore` (key `jobhunt.session`), and
    `MemorySessionStore` (tests only, exposes `Map<String, String> saved`)
  - `class ApiClient { ApiClient({required String baseUrl, required SessionStore session, http.Client? client, Duration timeout = const Duration(seconds: 10), DateTime Function() now = DateTime.now}); Stream<void> get sessionExpired; Future<T> request<T>(String method, String path, {Object? body, required T Function(Object? json) parse}); Future<void> clearSession(); }`
    — `parse` gets the decoded JSON (`null` for a 204); the cookies are read from the store once,
    before the first request; a changed jar is written back.

- [ ] **Step 1: Write the failing tests** in `api_client_test.dart`

Build the client with `MockClient` (from `package:http/testing.dart`), a `MemorySessionStore`,
`baseUrl: 'http://test.local'`, a fixed `now`, and record each request. A helper
`json(Object? body, int status, {Map<String, String> headers})` returns
`http.Response.bytes(utf8.encode(jsonEncode(body)), status, headers: headers)`.

```dart
test('sends the saved cookies and saves the new ones', () async {
  // store starts {'access_token': 'a1', 'refresh_token': 'r1'}
  // GET /api/jobs answers 200 [] with set-cookie: '$access, $refresh' (Task 1's two lines)
  await api.request('GET', '/api/jobs', parse: (j) => j);
  expect(requests.single.headers['cookie'], 'access_token=a1; refresh_token=r1');
  expect(store.saved, {'access_token': 'jwt.a.b', 'refresh_token': 'r1'});
});
test('a 401 refreshes once and retries', ...);
  // /api/jobs 401, then /api/auth/refresh 200 with new cookies, then /api/jobs 200 ['ok']
  // → result ['ok']; paths in order [/api/jobs, /api/auth/refresh, /api/jobs];
  //   the retry carries the new cookie
test('two 401s at once share one refresh', ...);
  // two requests in Future.wait, both 401 first → exactly one /api/auth/refresh
test('refreshes for /api/auth/me', ...);
  // GET /api/auth/me 401 → refresh 200 → me 200 → returns the user JSON
test('no refresh cookie, no refresh', ...);
  // store starts empty; GET /api/auth/me 401 → no /api/auth/refresh request; sessionExpired never
  //   emits; throws ApiException status 401
test('a 401 from login is an answer, not an expired session', ...);
  // POST /api/auth/login 401 {message: 'Invalid email or password'} → no refresh request;
  //   throws ApiException(http, 'Invalid email or password', status: 401)
test('a refresh 401 ends the session', ...);
  // sessionExpired emits once; store.saved is empty; throws the original 401
test('a refresh 429 keeps the session', ...);
  // refresh 429 → throws ApiException status 429; sessionExpired never emits; store unchanged
test('no connection keeps the session', ...);
  // MockClient throws http.ClientException → ApiErrorKind.network,
  //   message 'Could not reach JobHunt at http://test.local.'; store unchanged
test('a slow answer times out', ...);
  // timeout: 10 ms, MockClient waits 50 ms → ApiErrorKind.timeout, 'The server took too long to answer.'
test('takes the first message of a validation error', ...);
  // 400 {message: ['title: Too long', 'x']} → message 'title: Too long'
test('a 5xx without a message', ...);
  // 502 with body 'Bad Gateway' → 'The server is not responding. Please try again.'
test('decodes UTF-8 whatever the content type says', ...);
  // 200 bytes of '{"title":"นักพัฒนา Flutter"}', headers {'content-type': 'application/json'}
  //   → parse receives {'title': 'นักพัฒนา Flutter'}
test('a parse error is an invalid response', ...);
  // parse: (j) => throw const FormatException('x') → ApiErrorKind.invalidResponse,
  //   'The server sent an unexpected response.'
test('a 204 passes null to parse', ...);
test('sends a JSON body', ...);
  // PATCH with body {'status': 'APPLIED'} → content-type application/json, body '{"status":"APPLIED"}'
```

- [ ] **Step 2: Run them to see them fail**

Run: `flutter test test/core/network`
Expected: FAIL, `ApiClient` is not defined.

- [ ] **Step 3: Implement** the files above

Read `Set-Cookie` lines with `response.headersSplitValues['set-cookie']`. The shared refresh is a
`Future<ApiException?>? _refreshing` that is cleared when it completes, the way
`createRefresher` works in `apps/web/src/lib/api/browser.ts`. Headers on every request:
`accept: application/json`, plus `content-type: application/json` when there is a body.

- [ ] **Step 4: Run the tests**

Run: `flutter test test/core && flutter analyze`
Expected: PASS; `No issues found!`.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/lib/core apps/mobile/test
git commit -m "feat(mobile): api client with the cookie session and a shared refresh"
```

---

### Task 3: Failures, the use-case base, and the facts feature (the first full vertical slice)

**Files:**

- Create: `apps/mobile/lib/core/errors/failures.dart`, `apps/mobile/lib/core/usecase/usecase.dart`
- Create: `apps/mobile/lib/features/facts/domain/entities/fact.dart`,
  `domain/repositories/facts_repository.dart`, `domain/usecases/get_facts.dart`
- Create: `apps/mobile/lib/features/facts/data/models/fact_model.dart`,
  `data/datasources/facts_remote_data_source.dart`, `data/repositories/facts_repository_impl.dart`
- Create: `apps/mobile/test/support/fixtures.dart`
- Test: `apps/mobile/test/core/errors/failures_test.dart`, `test/features/facts/data/models/fact_model_test.dart`,
  `test/features/facts/data/datasources/facts_remote_data_source_test.dart`,
  `test/features/facts/data/repositories/facts_repository_impl_test.dart`,
  `test/features/facts/domain/usecases/get_facts_test.dart`

**Interfaces:**

- Consumes: `ApiClient`, `ApiException` (Task 2).
- Produces:
  - `Failure` and `NetworkFailure`, `AuthFailure`, `NotFoundFailure`, `RateLimitFailure`,
    `ServerFailure`; `Failure failureFrom(Object error)` (Global Constraints)
  - `UseCase<T, Params>`, `NoParams` (Global Constraints)
  - `class Fact extends Equatable { const Fact({required this.id, required this.project, required this.statement, required this.source, required this.tags}); }`
    with `String? source`, `List<String> tags`
  - `class FactModel extends Fact { factory FactModel.fromJson(Object? json); static List<FactModel> listFromJson(Object? json); }`
  - `abstract class FactsRemoteDataSource { Future<List<FactModel>> getFacts(); }` (`GET /api/facts`) and
    `FactsRemoteDataSourceImpl({required ApiClient client})`
  - `abstract class FactsRepository { Future<Either<Failure, List<Fact>>> getFacts(); }` and
    `FactsRepositoryImpl({required FactsRemoteDataSource remote})`
  - `class GetFacts implements UseCase<List<Fact>, NoParams> { GetFacts(FactsRepository repository); }`
  - in `fixtures.dart` (invented data only; later tasks rely on these exact contents and change
    single keys of the returned map, e.g. `jobJson()..['matchStale'] = true`):
    - `Map<String, Object?> factJson({String id = 'fact-1', String project = 'Recipe App'})`:
      statement `Built the Recipe App screens in Flutter.`, source `https://example.com/recipe-app`,
      tags `['Flutter']`, ISO dates
    - `Map<String, Object?> jobJson({String id = 'job-1', String? title = 'Flutter Developer', String status = 'SAVED', String extractionStatus = 'DONE', bool withMatch = true})`:
      company `Acme Co., Ltd.`, salary 25000–35000, `appliedAt: null`, notes `null`,
      `extractionStale: false`, `matchStatus: 'DONE'` (`'NONE'` with `match: null` when `withMatch`
      is false), `matchStale: false`; extraction: years 2–4, salary 25000–35000 `THB` / `month`,
      location `Bangkok`, workMode `hybrid`, seniority `junior`, employmentType `full-time`,
      requiredSkills `['Flutter', 'Dart', 'การทดสอบ']`, preferredSkills `['Firebase']`; match:
      score 72, required 4 of 6, preferred 1 of 2, skills include `Flutter` (required, factIds
      `['fact-1']`, reason `Recipe App uses Flutter.`) and `Kotlin` (required, factIds `[]`,
      reason `null`), recommendedProjects `[{project: Recipe App, skills: 3}]`, rejectedCitations 0

- [ ] **Step 1: Write the failing tests**

`failures_test.dart`, one test per line of the Failures list in Global Constraints, e.g.
`failureFrom(const ApiException(ApiErrorKind.http, 'Job not found', status: 404))` equals
`const NotFoundFailure('Job not found')`; a 429 gives a `RateLimitFailure` whose message is
`Too many attempts. Try again in a minute.`; `StateError('x')` gives
`ServerFailure('Something went wrong. Please try again.')`.

`fact_model_test.dart`: `FactModel.listFromJson([factJson()])` gives one fact with that source and
tags; `source: null` is allowed; `tags: 'x'` and a missing `id` throw `FormatException`.

`facts_remote_data_source_test.dart` (`ApiClient` over `MockClient`): calls `GET /api/facts` and
returns the models.

`facts_repository_impl_test.dart` (mocktail data source): models → `Right(list)`;
`ApiException(network, …)` → `Left(NetworkFailure(…))`.

`get_facts_test.dart`: `GetFacts(repo)(const NoParams())` returns what `repo.getFacts()` returns.

- [ ] **Step 2: Run them to see them fail**

Run: `flutter test test/core/errors test/features/facts`
Expected: FAIL, the types are not defined.

- [ ] **Step 3: Implement** the files above. Models parse with Dart 3 map patterns (`case` with
      typed bindings; on no match `throw const FormatException('fact')`).

- [ ] **Step 4: Run the tests**

Run: `flutter test && flutter analyze`
Expected: PASS; `No issues found!`.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/lib apps/mobile/test
git commit -m "feat(mobile): failures, the use-case base and the facts feature"
```

---

### Task 4: The jobs feature: domain and data, plus text helpers

**Files:**

- Create: `apps/mobile/lib/features/jobs/domain/entities/job.dart`, `job_extraction.dart`, `job_match.dart`
- Create: `apps/mobile/lib/features/jobs/domain/repositories/jobs_repository.dart`
- Create: `apps/mobile/lib/features/jobs/domain/usecases/get_jobs.dart`, `get_job.dart`, `update_job_status.dart`
- Create: `apps/mobile/lib/features/jobs/data/models/job_model.dart`, `job_extraction_model.dart`, `job_match_model.dart`
- Create: `apps/mobile/lib/features/jobs/data/datasources/jobs_remote_data_source.dart`
- Create: `apps/mobile/lib/features/jobs/data/repositories/jobs_repository_impl.dart`
- Create: `apps/mobile/lib/features/jobs/presentation/utils/job_text.dart`
- Test: `apps/mobile/test/features/jobs/data/models/job_model_test.dart`,
  `test/features/jobs/data/datasources/jobs_remote_data_source_test.dart`,
  `test/features/jobs/data/repositories/jobs_repository_impl_test.dart`,
  `test/features/jobs/domain/usecases/jobs_usecases_test.dart`,
  `test/features/jobs/presentation/utils/job_text_test.dart`

**Interfaces:**

- Consumes: `ApiClient` (Task 2); `Failure`, `failureFrom`, `UseCase`, `NoParams`, `jobJson` (Task 3).
- Produces (entities extend `Equatable`; field names as in `packages/shared/src/jobs.ts`,
  `extraction.ts`, `match.ts`; ISO strings become `DateTime`):
  - `enum JobStatus { saved('SAVED', 'Saved'), applied('APPLIED', 'Applied'), interview('INTERVIEW', 'Interview'), offer('OFFER', 'Offer'), rejected('REJECTED', 'Rejected'); final String apiValue; final String label; }`
  - `enum AiStatus { none, queued, running, done, failed; bool get busy; }` (API values in capitals)
  - `Salary {num? min, num? max, String? currency, String? period}`;
    `JobExtraction {String title, String? company, String seniority, String employmentType, int? yearsOfExperienceMin, int? yearsOfExperienceMax, Salary salary, String? location, String workMode, List<String> requiredSkills, List<String> preferredSkills}`
  - `Coverage {int matched, int total}`; `MatchedSkill {String skill, String kind, List<String> factIds, String? reason}`;
    `RecommendedProject {String project, int skills}`;
    `JobMatch {int score, Coverage required, Coverage preferred, List<MatchedSkill> skills, List<RecommendedProject> recommendedProjects, int rejectedCitations}`
  - `Job {String id, String? title, String? company, String? sourceUrl, String rawText, int? salaryMin, int? salaryMax, JobStatus status, DateTime? appliedAt, String? notes, DateTime updatedAt, AiStatus extractionStatus, JobExtraction? extraction, String? extractionError, bool extractionStale, AiStatus matchStatus, JobMatch? match, String? matchError, bool matchStale}`
    with `Job copyWith({JobStatus? status})`
  - `JobModel extends Job` (`factory JobModel.fromJson(Object? json)`, `static List<JobModel> listFromJson(Object? json)`);
    `JobExtractionModel extends JobExtraction`, `JobMatchModel extends JobMatch`, each with `fromJson`
  - `abstract class JobsRemoteDataSource { Future<List<JobModel>> getJobs(); Future<JobModel> getJob(String id); Future<JobModel> updateJobStatus(String id, JobStatus status); }`
    — `GET /api/jobs`, `GET /api/jobs/<encoded id>`, `PATCH /api/jobs/<encoded id>` with
    `{'status': apiValue}`; `JobsRemoteDataSourceImpl({required ApiClient client})`
  - `abstract class JobsRepository { Future<Either<Failure, List<Job>>> getJobs(); Future<Either<Failure, Job>> getJob(String id); Future<Either<Failure, Job>> updateJobStatus(String id, JobStatus status); }`
    and `JobsRepositoryImpl({required JobsRemoteDataSource remote})`
  - `GetJobs implements UseCase<List<Job>, NoParams>`; `GetJob implements UseCase<Job, GetJobParams>`
    with `GetJobParams(String id)`; `UpdateJobStatus implements UseCase<Job, UpdateJobStatusParams>`
    with `UpdateJobStatusParams({required String id, required JobStatus status})`
  - in `job_text.dart`: `String jobTitle(Job job)`, `String formatExperience(int? min, int? max)`,
    `String formatSalary(Salary salary)`, `String? formatJobSalary(int? min, int? max)`,
    `String coverageText(JobMatch match)`, `String? rejectedText(int count)`,
    `String optionLabel(String value)` (`unknown` → `Not stated`, else first letter capitalised),
    `String workModeLabel(String value)` (`On-site`, `Hybrid`, `Remote`, `Not stated`),
    `String formatDate(DateTime date)` (local `YYYY-MM-DD`)

- [ ] **Step 1: Write the failing tests**

`job_model_test.dart`:

- `JobModel.fromJson(jobJson())` has `status == JobStatus.saved`, the extraction's
  `requiredSkills` (with `การทดสอบ`), the match's `score` 72, `updatedAt` as the fixture's date.
- `jobJson(withMatch: false)` with `extraction` set to `null` parses with both `null`.
- An unknown status (`'ARCHIVED'`), a `score` given as a string, and a missing `id` each throw
  `FormatException`.

`jobs_remote_data_source_test.dart` (`MockClient`): `updateJobStatus('a/b', JobStatus.applied)`
sends `PATCH /api/jobs/a%2Fb` with body `{"status":"APPLIED"}`; `getJobs()` calls `GET /api/jobs`.

`jobs_repository_impl_test.dart` (mocktail data source): a model → `Right`; a 404
`ApiException` with `Job not found` → `Left(NotFoundFailure('Job not found'))`.

`jobs_usecases_test.dart`: each use case passes its params to the matching repository method and
returns its result.

`job_text_test.dart`, the same outputs as the web app's helpers:

- `jobTitle`: title → title; no title and `queued` → `Analysing…`; no title and `failed` →
  `Untitled job`
- `formatExperience(2, 4)` → `2–4 years`; `(0, null)` → `No experience required`; `(3, null)` →
  `3+ years`; `(null, 5)` → `Up to 5 years`; `(null, null)` → `—`
- `formatSalary(Salary(min: 25000, max: 35000, currency: 'THB', period: 'month'))` →
  `25,000–35,000 THB / month`; all null → `Not stated`; only min → `From 25,000 THB / month`
- `formatJobSalary(25000, 35000)` → `25,000–35,000 THB / month`; `(null, null)` → `null`
- `coverageText`: `4 of 6 required · 1 of 2 preferred`; with no preferred skills → `4 of 6 required`
- `rejectedText(0)` → `null`; `(1)` → `The AI cited 1 fact that does not exist; it was ignored.`;
  `(2)` → `The AI cited 2 facts that do not exist; they were ignored.`
- `optionLabel('full-time')` → `Full-time`; `('unknown')` → `Not stated`

- [ ] **Step 2: Run them to see them fail**

Run: `flutter test test/features/jobs`
Expected: FAIL, the types are not defined.

- [ ] **Step 3: Implement** the files above. Thousands separators are written by hand (no `intl`).

- [ ] **Step 4: Run the tests**

Run: `flutter test && flutter analyze`
Expected: PASS; `No issues found!`.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/lib apps/mobile/test
git commit -m "feat(mobile): jobs domain and data layers with text helpers"
```

---

### Task 5: The auth feature and `AuthBloc`

**Files:**

- Create: `apps/mobile/lib/features/auth/domain/entities/user.dart`, `domain/repositories/auth_repository.dart`
- Create: `apps/mobile/lib/features/auth/domain/usecases/get_current_user.dart`, `login.dart`, `logout.dart`, `watch_session_expired.dart`
- Create: `apps/mobile/lib/features/auth/data/models/user_model.dart`,
  `data/datasources/auth_remote_data_source.dart`, `data/repositories/auth_repository_impl.dart`
- Create: `apps/mobile/lib/features/auth/presentation/utils/login_validation.dart`
- Create: `apps/mobile/lib/features/auth/presentation/bloc/auth_bloc.dart`, `auth_event.dart`, `auth_state.dart`
- Test: `apps/mobile/test/features/auth/data/datasources/auth_remote_data_source_test.dart`,
  `test/features/auth/data/repositories/auth_repository_impl_test.dart`,
  `test/features/auth/domain/usecases/login_test.dart`,
  `test/features/auth/presentation/utils/login_validation_test.dart`,
  `test/features/auth/presentation/bloc/auth_bloc_test.dart`

**Interfaces:**

- Consumes: `ApiClient` (Task 2); `Failure`, `failureFrom`, `UseCase`, `NoParams` (Task 3).
- Produces:
  - `User {String id, String email}` (Equatable); `UserModel extends User` with `fromJson`
    (reads `{user: {id, email}}`)
  - `abstract class AuthRemoteDataSource { Future<UserModel> getMe(); Future<UserModel> login({required String email, required String password}); Future<void> logout(); Stream<void> get sessionExpired; }`
    — `GET /api/auth/me`, `POST /api/auth/login`, `POST /api/auth/logout` then
    `ApiClient.clearSession()` even when the request fails; `sessionExpired` is
    `ApiClient.sessionExpired`; `AuthRemoteDataSourceImpl({required ApiClient client})`
  - `abstract class AuthRepository { Future<Either<Failure, User?>> getCurrentUser(); Future<Either<Failure, User>> login({required String email, required String password}); Future<Either<Failure, void>> logout(); Stream<void> get sessionExpired; }`
    — `getCurrentUser` turns a 401 into `Right(null)`; `AuthRepositoryImpl({required AuthRemoteDataSource remote})`
  - `GetCurrentUser implements UseCase<User?, NoParams>`; `Login implements UseCase<User, LoginParams>`
    with `LoginParams({required String email, required String password})` — **`Login` trims and
    lower-cases the email** (the domain rule the api also applies); `Logout implements UseCase<void, NoParams>`;
    `class WatchSessionExpired { WatchSessionExpired(AuthRepository repository); Stream<void> call(); }`
  - `String? validateEmail(String? value)`, `String? validatePassword(String? value)`
  - `enum AuthStatus { unknown, offline, unauthenticated, authenticated }`;
    `class AuthState extends Equatable { const AuthState({this.status = AuthStatus.unknown, this.user, this.submitting = false, this.error}); }`
  - `sealed class AuthEvent`: `AuthStarted()`, `AuthLoginRequested({required String email, required String password})`,
    `AuthLogoutRequested()`, `AuthSessionExpired()`
  - `class AuthBloc extends Bloc<AuthEvent, AuthState> { AuthBloc({required GetCurrentUser getCurrentUser, required Login login, required Logout logout, required WatchSessionExpired watchSessionExpired}); }`
    — adds `AuthSessionExpired` for each event of `watchSessionExpired()`

- [ ] **Step 1: Write the failing tests**

`login_validation_test.dart`: `validateEmail('ann@example')` → `Enter a valid email address`;
`validateEmail(' ann@example.com ')` → `null`; `validatePassword('')` → `Enter your password`; a
129-character password → `Use at most 128 characters`; `'x'` → `null`.

`auth_remote_data_source_test.dart` (`MockClient`): `login` sends `{"email":…,"password":…}` and
returns the user; `logout` clears the store even when the api answers 500.

`auth_repository_impl_test.dart` (`MockClient` under a real data source, so the 401 goes through
`ApiClient`): `getCurrentUser()` is `Right(null)` when `me` and the refresh both answer 401; a
network error is `Left(NetworkFailure(…))`; `login` with a 401 is
`Left(AuthFailure('Invalid email or password'))`.

`login_test.dart` (mocktail repository): `Login(repo)(LoginParams(email: ' Ann@Example.COM ', password: 'p'))`
calls `repo.login(email: 'ann@example.com', password: 'p')`.

`auth_bloc_test.dart` (`blocTest`; mocktail `AuthRepository` under the real use cases;
`sessionExpired` from a `StreamController<void>`):

- `AuthStarted`, `Right(user)` → `[AuthState(status: authenticated, user: u)]`
- `AuthStarted`, `Right(null)` → `[AuthState(status: unauthenticated)]`
- `AuthStarted`, `Left(NetworkFailure('Could not reach JobHunt at http://test.local.'))` →
  `[AuthState(status: offline, error: that message)]`
- `AuthStarted` with `RateLimitFailure()` or `ServerFailure('x', statusCode: 503)` → `offline`;
  with `ServerFailure('x', statusCode: 400)` → `unauthenticated`
- `AuthLoginRequested` success → `[unauthenticated + submitting, authenticated with user]`
- `AuthLoginRequested`, `Left(AuthFailure('Invalid email or password'))` → last state
  `unauthenticated`, `submitting: false`, `error: 'Invalid email or password'`
- `AuthLogoutRequested` with `Left(ServerFailure(…))` → `[AuthState(status: unauthenticated)]`
- a `sessionExpired` event → `[AuthState(status: unauthenticated, error: 'Your session ended. Sign in again.')]`

- [ ] **Step 2: Run them to see them fail**

Run: `flutter test test/features/auth`
Expected: FAIL, the types are not defined.

- [ ] **Step 3: Implement** the files above. `AuthStarted` emits only its result (the initial
      state is already `unknown`); the state while signing in keeps `status: unauthenticated`.

- [ ] **Step 4: Run the tests**

Run: `flutter test && flutter analyze`
Expected: PASS; `No issues found!`.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/lib apps/mobile/test
git commit -m "feat(mobile): auth feature with use cases and AuthBloc"
```

---

### Task 6: DI, router, splash and login pages

**Files:**

- Create: `apps/mobile/lib/core/di/injection_container.dart`
- Create: `apps/mobile/lib/core/router/app_router.dart`
- Create: `apps/mobile/lib/app.dart`
- Create: `apps/mobile/lib/features/auth/presentation/pages/splash_page.dart`, `login_page.dart`
- Create: `apps/mobile/lib/features/jobs/presentation/pages/board_page.dart` (placeholder
  `Scaffold(appBar: AppBar(title: Text('Your jobs')))`, replaced in Task 7); `/jobs/:id` builds a
  placeholder `Scaffold` until Task 8
- Modify: `apps/mobile/lib/main.dart`
- Test: `apps/mobile/test/core/router/app_router_test.dart`,
  `test/features/auth/presentation/pages/login_page_test.dart`

**Interfaces:**

- Consumes: the repositories, use cases and `AuthBloc` (Tasks 3–5); `SecureSessionStore`,
  `ApiClient`, `apiUrl` (Task 2).
- Produces:
  - `final sl = GetIt.instance;`, `Future<void> initDependencies()`, `void registerUseCasesAndBlocs()`
    (Global Constraints)
  - `GoRouter createRouter(AuthBloc auth)` — initial location `/splash`; routes `/splash`,
    `/login`, `/jobs`, `/jobs/:id`; redirect: `unknown`/`offline` → `/splash`, `unauthenticated` →
    `/login`, `authenticated` on `/splash` or `/login` → `/jobs`, otherwise stay; it re-runs on
    every `AuthBloc` state (a small `ChangeNotifier` that listens to `auth.stream`)
  - `class JobHuntApp extends StatefulWidget` — takes `sl<AuthBloc>()`, makes the router once,
    `BlocProvider.value(value: authBloc, child: MaterialApp.router(title: 'JobHunt AI', theme: Material 3 from a seed colour))`
  - `LoginPage` / `LoginView`, `SplashPage` (both read the app-wide `AuthBloc` from context)
  - `main()`: `WidgetsFlutterBinding.ensureInitialized()`, `await initDependencies()`,
    `sl<AuthBloc>().add(AuthStarted())`, `runApp(const JobHuntApp())`

- [ ] **Step 1: Write the failing widget tests**

`app_router_test.dart` (`setUp`: `await sl.reset()`, register mocktail `AuthRepository`,
`JobsRepository`, `FactsRepository`, call `registerUseCasesAndBlocs()`, then
`sl<AuthBloc>().add(AuthStarted())` and pump `JobHuntApp`):

- `getCurrentUser` → `Right(user)`: `Your jobs` shows
- `getCurrentUser` → `Right(null)`: the `Sign in` title shows
- `getCurrentUser` → `Left(NetworkFailure('Could not reach JobHunt at http://test.local.'))`: that
  text, `Start JobHunt on your computer (docker compose up), then try again.` and `Try again`;
  after stubbing `Right(user)`, tapping `Try again` → `Your jobs`

`login_page_test.dart` (`LoginView` under `BlocProvider.value` of a real `AuthBloc` built from
real use cases over a mock repository):

- tapping `Sign in` with empty fields shows `Enter a valid email address` and `Enter your password`
  and never calls `login`
- with `Ann@Example.com` and `secret12`, tapping `Sign in` calls
  `login(email: 'ann@example.com', password: 'secret12')`; while it is pending the button shows
  `Signing in…` and is disabled
- `Left(AuthFailure('Invalid email or password'))` shows that text under the form
- a state with `error: 'Your session ended. Sign in again.'` shows that text

- [ ] **Step 2: Run them to see them fail**

Run: `flutter test test/core/router test/features/auth/presentation/pages`
Expected: FAIL.

- [ ] **Step 3: Implement** the files above. The password field is obscured with
      `autofillHints: [AutofillHints.password]`; the email field uses `TextInputType.emailAddress`.

- [ ] **Step 4: Run the tests**

Run: `flutter test && flutter analyze`
Expected: PASS; `No issues found!`.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/lib apps/mobile/test
git commit -m "feat(mobile): dependency injection, router with auth redirects, sign-in page"
```

---

### Task 7: The board

**Files:**

- Create: `apps/mobile/lib/features/jobs/presentation/bloc/board/board_bloc.dart`, `board_event.dart`, `board_state.dart`
- Create: `apps/mobile/lib/features/jobs/presentation/widgets/job_card.dart`, `ai_badge.dart`
- Modify: `apps/mobile/lib/features/jobs/presentation/pages/board_page.dart` (`BoardPage` + `BoardView`)
- Modify: `apps/mobile/lib/core/di/injection_container.dart` (register `BoardBloc` as a factory)
- Test: `apps/mobile/test/features/jobs/presentation/bloc/board_bloc_test.dart`,
  `test/features/jobs/presentation/pages/board_page_test.dart`

**Interfaces:**

- Consumes: `GetJobs`, `UpdateJobStatus`, `Job`, `JobStatus`, `AiStatus`, `jobTitle` (Task 4);
  `AuthLogoutRequested` (Task 5).
- Produces:
  - `sealed class BoardEvent`: `BoardRefreshed()`, `BoardJobMoved({required String jobId, required JobStatus status})`
  - `enum BoardStatus { loading, ready, failure }`;
    `class BoardState extends Equatable { const BoardState({this.status = BoardStatus.loading, this.jobs = const [], this.error, this.moveError}); }`
  - `class BoardBloc extends Bloc<BoardEvent, BoardState> { BoardBloc({required GetJobs getJobs, required UpdateJobStatus updateJobStatus}); }`
  - `AiBadge({required AiStatus status, String runningText = 'Analysing', String failedText = 'Analysis failed'})`
    — nothing for `none` and `done`
  - `BoardPage` provides `sl<BoardBloc>()..add(BoardRefreshed())`; tapping a card does
    `await context.push('/jobs/<id>')` and then adds `BoardRefreshed()`

Layout:

```
┌ Your jobs ──────────────────── [⎋ Sign out] ┐
│ Saved (2) │ Applied (1) │ Interview (0) │ … │  ← scrollable TabBar
├─────────────────────────────────────────────┤
│ Flutter Developer                     [⋮]   │  ← ⋮ = Move: "Move to Applied", …
│ Acme Co., Ltd.   [Analysing]                │
│ …                                           │  ← pull to refresh; empty tab: "No jobs"
```

- [ ] **Step 1: Write the failing tests**

`board_bloc_test.dart` (mocktail `JobsRepository` under the real use cases):

- `BoardRefreshed` → `[ready with the jobs]`
- `BoardRefreshed` failing with no jobs → `[failure, error: message]`
- `BoardRefreshed` failing after a load → jobs kept, `status: ready`, `error` set
- `BoardJobMoved` → first the job with the new status (before the repository answers), then the job
  the repository returned; `moveError` cleared
- **Review Focus 4:** jobs `a` and `b` in `saved`; move `a` → applied succeeds, move `b` → offer
  fails with `NotFoundFailure('Job not found')` → final state: `a` applied, `b` back in `saved`,
  `moveError: 'Job not found'`. The rollback restores only the failed job's old status, so it
  cannot undo another move.

`board_page_test.dart` (`BoardView` under `BlocProvider.value` of a real `BoardBloc`, and the app's
`AuthBloc` over a mock auth repository):

- tabs read `Saved (2)`, `Applied (1)`, `Interview (0)`, `Offer (0)`, `Rejected (0)`
- an empty tab shows `No jobs`
- a job with no title and `extractionStatus: 'QUEUED'` shows `Analysing…` and the `Queued` badge
- the `Move` menu of a saved job lists `Move to Applied` … `Move to Rejected` (not
  `Move to Saved`); choosing `Move to Applied` calls `updateJobStatus(id, JobStatus.applied)`
- a failed move shows its message in a `SnackBar`
- tapping `Sign out` calls the auth repository's `logout`

- [ ] **Step 2: Run them to see them fail**

Run: `flutter test test/features/jobs/presentation`
Expected: FAIL.

- [ ] **Step 3: Implement** the bloc, the widgets and the page. A failed first load shows the
      message with `Try again`; an error after a load is a line above the tabs, with the board still
      shown.

- [ ] **Step 4: Run the tests**

Run: `flutter test && flutter analyze`
Expected: PASS; `No issues found!`.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/lib apps/mobile/test
git commit -m "feat(mobile): job board with status tabs and moves that roll back on failure"
```

---

### Task 8: The job page (analysis and match, read-only)

**Files:**

- Create: `apps/mobile/lib/features/jobs/presentation/bloc/job_detail/job_detail_cubit.dart`, `job_detail_state.dart`
- Create: `apps/mobile/lib/features/jobs/presentation/pages/job_detail_page.dart` (`JobDetailPage` + `JobDetailView`)
- Create: `apps/mobile/lib/features/jobs/presentation/widgets/analysis_section.dart`, `match_section.dart`
- Create: `apps/mobile/lib/features/facts/presentation/widgets/fact_chip.dart`
- Modify: `apps/mobile/lib/core/router/app_router.dart`, `apps/mobile/lib/core/di/injection_container.dart`
- Test: `apps/mobile/test/features/jobs/presentation/bloc/job_detail_cubit_test.dart`,
  `test/features/jobs/presentation/pages/job_detail_page_test.dart`

**Interfaces:**

- Consumes: `GetJob`, `UpdateJobStatus`, `Job`, `JobMatch`, the `job_text.dart` helpers (Task 4);
  `GetFacts`, `Fact` (Task 3); `AiBadge` (Task 7).
- Produces:
  - `enum JobDetailStatus { loading, ready, failure }`;
    `class JobDetailState extends Equatable { const JobDetailState({this.status = JobDetailStatus.loading, this.job, this.facts = const {}, this.error, this.notFound = false, this.updating = false, this.actionError}); }`
    — `facts` is keyed by fact id
  - `class JobDetailCubit extends Cubit<JobDetailState> { JobDetailCubit({required GetJob getJob, required GetFacts getFacts, required UpdateJobStatus updateJobStatus, required String jobId}); Future<void> load(); Future<void> changeStatus(JobStatus status); }`
    — `load` fetches the job and the facts together; a reload keeps the shown job while it runs;
    registered with `sl.registerFactoryParam<JobDetailCubit, String, void>`
  - `FactChip(Fact fact)` (opens the dialog), `DeletedFactChip()`
  - `JobDetailPage({required String id})` provides `sl<JobDetailCubit>(param1: id)..load()`

Layout, top to bottom in one scroll view with pull to refresh:

```
Flutter Developer                       ← title (jobTitle), company below
Status [Applied ▾]   Applied on 2026-12-08
25,000–35,000 THB / month · https://…  ← the job's salary and link as selectable text
── AI analysis [badge] ───────────────
Required skills  [Flutter] [Dart] [การทดสอบ]
Preferred skills [Firebase]
Experience 2–4 years   Salary …   Location …   Work mode …   Seniority …   Employment …
── Match with my facts [badge] ───────
72   4 of 6 required · 1 of 2 preferred
✓ Flutter  required  [Recipe App]      ← fact chip; reason below
✗ Kotlin   required  No evidence
Lead with: Recipe App (3 skills)
── Notes ───────────────────────────── (only when there are notes)
── Job post ▸ ──────────────────────── (ExpansionTile, collapsed)
```

- [ ] **Step 1: Write the failing tests**

`job_detail_cubit_test.dart` (mocktail repositories under the real use cases):

- `load` → `ready` with the job and `facts` keyed by id
- `load` with `NotFoundFailure` → `failure`, `notFound: true`
- `load` with `NetworkFailure` → `failure`, `error` set, `notFound: false`
- `changeStatus(JobStatus.interview)` → `updating: true`, then the job from the repository,
  `updating: false`
- `changeStatus` failing with `NotFoundFailure('Job not found')` (the job was deleted on the web)
  → the status is unchanged, `actionError: 'Job not found'`

`job_detail_page_test.dart` (`JobDetailView` under `BlocProvider.value` of a real cubit, data from
`jobJson()` and `factJson()`):

- shows the title, `AI analysis`, the required skills including `การทดสอบ`, `Experience` and
  `2–4 years`
- shows `72`, `4 of 6 required · 1 of 2 preferred`, a `Recipe App` chip on the `Flutter` row,
  `No evidence` on the `Kotlin` row, `Lead with: Recipe App (3 skills)`
- a cited fact id missing from the facts shows `Deleted fact`
- tapping the `Recipe App` chip opens a dialog with `Built the Recipe App screens in Flutter.` and
  `Source: https://example.com/recipe-app`
- `extractionStatus: 'NONE'` shows `Not analysed yet. Analyse it in the web app.`; no match shows
  `Not matched yet. Run Match in the web app.`; `matchStale: true` shows
  `Your facts or the post analysis changed since this match.`; `rejectedCitations: 1` shows
  `The AI cited 1 fact that does not exist; it was ignored.`
- a `NotFoundFailure` on load shows `Job not found.`
- choosing `Interview` in the status dropdown calls `updateJobStatus(id, JobStatus.interview)`;
  a failure shows the message in a `SnackBar`

- [ ] **Step 2: Run them to see them fail**

Run: `flutter test test/features/jobs/presentation`
Expected: FAIL.

- [ ] **Step 3: Implement** the cubit, the page, both sections, the chips, the route and the DI
      registration. The `SnackBar` comes from a `BlocListener` that fires when `actionError` changes
      to a non-null value.

- [ ] **Step 4: Run the tests**

Run: `flutter test && flutter analyze && dart format --output=none --set-exit-if-changed lib test`
Expected: PASS; `No issues found!`; no formatting changes.

- [ ] **Step 5: Commit**

```bash
git add apps/mobile/lib apps/mobile/test
git commit -m "feat(mobile): job page with the analysis, the match and status changes"
```

---

### Task 9: Run it for real, and document how to run it

**Files:**

- Modify: `README.md` (a `Mobile app (Android)` section)
- Modify (outside the repo, not committed): `C:\Important_university\internship-doc\JobHunt-AI-Plan.md` (P2a status line)

- [ ] **Step 1: Start the stack and the emulator**

Run at the root: `docker compose up -d`; check `curl -s http://localhost:3000/api/health` →
`{"status":"ok","db":"up"}`. Run: `flutter emulators --launch Pixel_7`, then in `apps/mobile`:
`flutter run -d emulator-5554`.
Expected: the app builds and opens on the splash, then the sign-in page. (If Gradle stops on
unaccepted Android licenses, the user runs `flutter doctor --android-licenses` themselves.)

- [ ] **Step 2: Walk through it by hand** (the user signs in with their own account; Claude does
      not type their password)

- signed in → the board shows the same jobs as `http://localhost:3000/jobs`, Thai text intact
- move a job → the web board shows the new column after a reload
- open a job → the analysis and match agree with the web page; a fact chip opens its dialog
- kill the app and reopen → still signed in (cookies kept)
- `docker compose stop web`, reopen → the offline splash; `docker compose start web`, `Try again`
  → the board
- sign out → the sign-in page; reopen → still signed out

Expected: every line behaves as written. Anything that does not gets a failing test first, then
the fix, then the line is repeated.

- [ ] **Step 3: Document**

`README.md`, section `Mobile app (Android)`: what it does; `flutter run` on the emulator (default
`API_URL=http://10.0.2.2:3000`); a real phone on the same Wi-Fi with
`flutter run --dart-define=API_URL=http://<computer's LAN IP>:3000`, and that Windows Firewall
must allow port 3000; it needs the Docker stack running, and Ollama only for analyses the web app
starts; the `apps/mobile` test command.

- [ ] **Step 4: Final check**

Run in `apps/mobile`: `flutter test && flutter analyze && dart format --output=none --set-exit-if-changed lib test`;
at the root: `pnpm format:check`.
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git add README.md
git commit -m "docs: how to run the Android app"
```

---

### Task 10: The build-it-yourself guide (`mobile.md`)

**Files:**

- Create (outside the repo, not committed): `C:\Important_university\internship-doc\JobHunt-AI-explained\mobile.md`

The user wants to understand this app well enough to build the same structure alone in later
projects. Thai prose; code, file and class names in English; every snippet copied from the
finished code (shortened with `// …` where needed), never invented.

- [ ] **Step 1: Write the guide** with these sections, in this order:

1. ภาพรวม: what the app does, the layer diagram and the dependency rule (presentation → domain ←
   data), how a request reaches the api (emulator → `10.0.2.2:3000` → web proxy → api)
2. ลำดับที่สร้าง และเหตุผล: the order of Tasks 1–8 and why it goes from the inside out
3. ทีละชั้น, using the facts feature as the worked example (Task 3) and the jobs feature as the
   second: entity → repository interface → use case (+ Params) → model (`fromJson` with Dart 3
   patterns) → remote data source → repository impl (`Either`, `failureFrom`) → bloc or cubit →
   page/view → DI registration → route
4. `ApiClient` in depth: the cookie jar, the shared refresh, why `/api/auth/me` refreshes and a
   first launch does not, UTF-8 decoding
5. Flows step by step: app start (splash → me → refresh), sign in, moving a job with rollback,
   session ended
6. Testing recipes, one short real example each: `MockClient`, mocktail with `Either`,
   `blocTest`, a widget test with `BlocProvider.value`, `sl.reset()` + `registerUseCasesAndBlocs()`
7. Checklist "เพิ่ม feature ใหม่" (the files to create in order, the tests to write first, where
   to register it), usable in any later Flutter project
8. Commands used most (`flutter create`, `pub add`, `test`, `analyze`, `format`, `run` with
   `--dart-define`, emulators)
9. แบบฝึกหัด: build a read-only "My facts" screen alone (a facts list grouped by project, reached
   from the board's app bar), with the acceptance points and the tests to write; no solution
10. คำถามทบทวน: 10 questions, each naming the file that answers it

- [ ] **Step 2: Check it against the code**

Every file path, class, method and command named in the guide exists in `apps/mobile` (check each
with a search); every snippet matches the code.
Expected: no name that the code does not have.
