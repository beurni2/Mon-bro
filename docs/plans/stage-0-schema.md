# Stage 0, slice 5: the schema, time, authorization, the privacy matrix and the leak scanner

Branch `api/st0-schema`, from `main` at `ae54939`. Lane: api. `docs/plans/stage-0.md` section 3, slice 5; `docs/MILESTONES.md`, Stage 0, "The database".

## Goal

The server's foundations, before any product route:
- the bootstrap, made for a role that isn't a superuser, and the migrations that close Supabase's data API (ADR-012, ADR-020; T15);
- identity and geography's tables (spec §26), with the constraints of `docs/TECH-DESIGN.md` section 7 that concern them;
- the time module and the dev clock (ADR-011; T1, T5);
- the authorization module, over spec §32's principals and spec §18's branch roles (T6, T7, T20);
- `services/api` with the contract's operations registered as Fastify routes (ADR-031), only the health check built;
- the privacy-matrix harness and the leak scanner, green on the routes that exist (`docs/TECH-DESIGN.md` section 9; T7, T9, T13).

Sources: spec §2, §18, §25, §26, §28, §32; T1, T5 to T9, T13, T15, T17, T20, T54, T57 to T60; ADR-005, ADR-011, ADR-012, ADR-020, ADR-031.

## Versions, read on 7 December 2026

| Tool | Pinned | Why |
|---|---|---|
| PostgreSQL | 17 (`ci`'s 17.11) | `monbro-dev` runs 17.12 (the founder ran `select version()` on 2026-12-07); Supabase's platform defaults to 17. Same major, so `ci`'s pin stands |
| Fastify | 5.12.8 | The newest 5.x |
| `@fastify/type-provider-typebox` | 6.3.0 | The version ADR-031 names, with `typebox` 1.4.8 as its peer. 6.3.1 was published today; nothing in it is needed. Its `TypeBoxValidatorCompiler` checks with TypeBox itself, so the API validates exactly as the contract's tests do: a body isn't coerced and keeps refusing unknown fields; the query and the path are converted from text |
| `postgres` | 4.2.0 | ADR-005's driver. 4.x rejects a transaction the server rolled back at COMMIT (`TRANSACTION_ROLLED_BACK`), where 3.x took it for a commit, and refuses queries on a released connection; it needs Node 20 or later and casts for parameters whose type the query doesn't fix |

## The database

- **`db/bootstrap.sql`**, adapted from Tadayo's (ADR-018), run by `ci`'s `db-bootstrap` as `postgres` and by `ops` on `dev` (slice 8b): the role `monbro_app` (login, no other attribute, a member of no role), the schema `app` it owns, `CONNECT` on the database; checks at the end fail the whole file. It can run again.
- **Migrations**, `db/migrations/NNNN_words.sql`, run by `services/api/src/db/migrate.ts` (adapted from Tadayo's `tools/ops/src/migrate.ts`) as `monbro_app`, one transaction each, recorded with their SHA-256 in `app.schema_migrations`. A changed applied file, a gap, or a file that leaves `app` open (`closedProblems`: a table without row-level security, with forced security or with a policy, a privilege for anyone else on a relation, a column, a routine, a type or a sequence, a default privilege, an owner other than `monbro_app`, a SECURITY DEFINER routine or one without its own `search_path`, anything `monbro_app` owns outside `app`, a large object, a trigger or rule on the ledger, and one of Supabase's API roles made a member of `monbro_app`) fails, and nothing of it is kept (T15, T59).
    - `0001_close_data_api.sql`: nothing on `app` for PUBLIC, `anon`, `authenticated` or `service_role`; `monbro_app`'s default privileges give PUBLIC no function or type.
    - `0002_shared_rules.sql`: `app.refuse_change(reason)`, the trigger that keeps a row or a table from changing.
    - `0003_identity_geography.sql` (spec §2, §26; T17):
        - `app.locality`: id, name, `country_code = 'BF'`, `time_zone = 'Africa/Ouagadougou'`, active, timestamps;
        - `app.zone`: id, its one locality, name (unique in its locality), active, timestamps;
        - `app.app_user`: id, display name (trimmed, 1 to 60 characters, one line, or none), locality, version (from 1), timestamps; the account, which a buyer and a shop's staff share (spec §18);
        - `app.user_phone`: the verified number, apart from the profile so no read of a profile can take it by accident ("Restrict phone access", spec §26; T13), E.164 for Burkina Faso (`+226` and 8 digits), unique;
        - `app.buyer_zone`: Mes zones, unique per buyer and zone (`docs/TECH-DESIGN.md` section 7), each zone in the buyer's locality, enforced by composite keys.
    - Every table has row-level security on with no policy, ids are opaque text (`ID_PATTERN`), instants are `timestamptz`.
- **`db/dev/dev_clock.sql`**, outside the numbered migrations, which run everywhere: `app.dev_clock`, one row, an offset in microseconds that only grows (triggers refuse a move back, a delete and a truncate). Made as `monbro_app` by the tests now, and by `ops` on `dev` from slice 8b.

## The time module (`services/api/src/time/`)

Adapted from Tadayo's `packages/domain/src/time/clock.ts`.
- `Clock.sample(tx)` reads `clock_timestamp()` in the caller's transaction, after its locks, as whole microseconds, under READ COMMITTED only (it refuses any other isolation, so the dev offset is read after the locks). `ServerNow` is made only by a clock.
- `prepareClock(environment, sql)`: `prod` refuses a database that has `app.dev_clock`, and its query has no offset at all (T5); `dev` refuses one that hasn't, or whose table isn't as `dev_clock.sql` makes it. Any other environment value is refused.
- A fake clock for tests (`time/testing.ts`), outside the package's main entry, which also refuses any isolation but READ COMMITTED.
- `server_time` is written to the millisecond, truncated, never rounded up (T1).

## The authorization module (`services/api/src/authz/`)

One module answers "may this actor do this to this object" (T6), with T7's answers: `NOT_FOUND` for anything the actor may not see, `FORBIDDEN` only for an action on what they can already see, `UNAUTHENTICATED` without a session.
- **Actors** (spec §32): a guest; a person (an account), with their active staff grants, each with its merchant, its branch (or every branch, for the owner), its roles and its validity; a Studio session, with its Studio roles and its second factor verified.
- **Scope** (T20; spec §18): the server resolves the roles an actor holds at a branch from the grants alone. A revoked or expired grant, or one at another merchant or branch, gives nothing; the branch the phone says is active gives nothing.
- **Rules built now**, each the contract's own (`packages/contracts/src/operations/`):
    - Studio: an operation's `studioRoles`, with a Studio session whose second factor is verified, else `FORBIDDEN` before anything is looked up (spec §32);
    - the caller's own account (`getMe`, `updateMe`, `replaceMyZones`);
    - Espace Pro's Stage 1 reads and writes: the merchant's full record, its staff and its branches for the owner; a branch for the owner and that branch's own staff (another branch's staff get `NOT_FOUND`); a branch's details and stock movements for the owner or a manager there.
- **Not built now:** answering requests, confirming prices, publishing a Plan d'offre, confirming a pickup and reading settlements (spec §18's sales clerk, cashier, manager and finance) come with the stages that build them, from spec §18 and §32's text.
- **Projections (T9):** one serializer per audience, each with its own field whitelist (`authz/projections.ts`). Now: the health check's, for everyone.

## The API (`services/api`)

- `buildApp(deps)`: Fastify 5 with TypeBox's validator; each built operation registered from its contract declaration, with the same schemas (ADR-031). A test fails when a route and `openapi.json` disagree, and when an operation is neither built nor listed with the slice that builds it.
- Answers: `Cache-Control: no-store`, `X-Request-Id`; errors as the contract's `ApiError` (`code`, `message`, `request_id`): a validation failure is 422 `INVALID_REQUEST`, an unknown path the neutral 404 `NOT_FOUND`, an unexpected failure 500 with no detail.
- Logs (T13, ADR-022): one line per request with its method, route, status and time; never a header's value, a body, a query or a path's ids beyond the route.
- `GET /v1/health`: 200 `{ status: "ok", server_time }` from the database's clock, 503 with no body when the database doesn't answer.
- `src/main.ts` reads `MONBRO_ENV` and `DATABASE_URL`, prepares the clock and listens; slice 8a builds the image around it.

## The privacy matrix and the leak scanner (`tests/src/privacy/`)

- **The matrix** is generated from `openapi.json`'s paths: every route the API registers × every role × every state the route's object has (`docs/TECH-DESIGN.md` section 9). A registered route with no row fails, and so does a row for a route that isn't registered. Each cell names its expected answer.
- **The roles** are listed in full (section 9's list). Those the schema can't make yet (a branch's staff, Studio's roles) are listed with the slice that makes them, and the test fails if that list changes without the matrix changing too.
- **The harness** runs each cell through Fastify's `inject` with the role's credentials, and, for routes with ids, with guessed and malformed ids (T7). Until slice 6 builds sessions, each signed-in role sends a made-up bearer token, planted as a sentinel: the one built route is public and reads no session, so there's no authenticator to plug a test one into yet. Slice 6 adds the API's session check and swaps the tokens for real sessions.
- **The leak scanner** runs on every answer the matrix produces and on every log line of the run:
    - shape: the status is one the operation declares, the body matches its schema, no key the contract doesn't name, `Cache-Control: no-store`;
    - whitelist: every object in an answer is of a schema the audience's whitelist lists, with only its fields (the scanner's own copy, so changing the serializer alone can't widen it);
    - sentinels: none of the world's planted values (phone numbers, names) where the audience may not see them, in a body, a header or a log line; no phone number, bearer token or code in any log line (T13).
- **Its teeth:** `harness.test.ts` and `scanner.test.ts` run the same checks on a test app with planted faults, and each fault must be caught by the check named for it: a route with no row, a 404 that differs from a missing object's, a field outside the whitelist, a sentinel in a body, a phone number in a log line.

## Tests first

- `services/api` (Vitest, no database): `authz/decide.test.ts` (each principal and branch role, revoked and expired grants, another merchant's and another branch's staff, Studio without a second factor, the phone's active branch ignored); `time/clock.test.ts` (the parsing and the isolation check, the prod/dev choice on a stubbed catalog); `app.test.ts` (routes equal the contract, 422 on a malformed query or body, the neutral 404, `no-store`, no body or header value in the logs).
- `tests` (`test:db`, against Postgres as `monbro_app`): `bootstrap.test.ts` (it runs again, `monbro_app`'s attributes and memberships, the schema's owner); `migrations.test.ts` (a changed, missing or repeated file, a file that opens `app` and one that ends its transaction are refused and leave nothing); `closed.test.ts` (no privilege for PUBLIC, `anon`, `authenticated` or `service_role` on `app` or anything in it; row-level security on every table, no policy); `identity.test.ts` (unique buyer and zone, a zone outside the buyer's locality refused, the phone's form and uniqueness, the name's form); `clock.test.ts` (`clock_timestamp()` after a lock wait, not the transaction's start; the dev clock moves forward only; `prod` refuses a database with `app.dev_clock`; `dev` refuses one without it).
- `tests` (`test:privacy`): `matrix.test.ts`, `harness.test.ts`, `scanner.test.ts`.
- `DATABASE_ADMIN_URL` is only for setting up the test database (`ci_steps.py db-bootstrap`, and `bootstrap.test.ts`, which runs `db/bootstrap.sql` again as `postgres` to prove it can run twice): every test, the matrix and the scanner connect as `monbro_app` through `DATABASE_URL` (ADR-020). The catalog's `has_*_privilege` functions let `monbro_app` prove what Supabase's roles can't do without taking them on.

## Not in this slice

- Sign-in, sessions and Studio's second factor (slice 6); the `ops` scripts, the seed and the Supabase probe (slice 8b); the image (slice 8a).
- Merchants, branches, staff grants and the catalog's tables (Stage 1).

## Done when

`ci` is green against Postgres 17, with `db-bootstrap`, `db-tests` and `privacy` running for real; the privacy and security review is done, with every finding fixed or answered.

## Changed after the reviews (PR #10)

Two fresh reviews of `553cb2e` (a general one, and a privacy and security one); each change below answers one of their findings, and the PR's Review section lists them all.
- **The connection** (`services/api/src/db/connection.ts`): `databaseTarget` takes only a `postgresql:` URL on the loopback with no query string or fragment (postgres.js reads `?host=` ahead of the URL's host, and turns other query keys into server settings), and `connect` passes the host, TLS off, debug off and `require_auth: scram-sha-256` explicitly, so neither the URL nor a `PG*` variable can move it. Slice 8b replaces the loopback rule with pinned TLS.
- **Answers before routing:** a path Fastify can't read (bad escapes, an over-long parameter) answers the neutral 404 with the usual headers and log line; HEAD isn't served; `INVALID_REQUEST` names a field only if the route's schema declares it, and only Fastify's content errors (`FST_ERR_CTP_*`) become 422.
- **Authorization:** `decide` takes the server's `ServerNow`, never a `Date`; `staff.manage` follows the contract (the owner; the merchant's other staff `FORBIDDEN`; everyone else `NOT_FOUND`), and `grant.revoke` is the owner's alone. A projection refuses a nested object until nested whitelists exist.
- **Display names:** a name refuses C0 and C1 controls, line and paragraph separators and bidi controls anywhere, and any space-like character at either end (NBSP, NNBSP, ideographic space, BOM); the contract's `displayText` and `app.is_display_text` share the rule, and a test checks they agree on every sample.
- **The dev clock:** `dev_clock.sql` makes its one row, and `prepareClock("dev")` refuses a table without exactly one; the sample reads the offset with no fallback.
- **Errors:** a failed migration is named by its file and the database's error code, with only identifier-shaped details (constraint, table, column, position), never the driver's message, which can quote a row.
- **The matrix and the scanner:** every request also sends a cookie, a user agent, a client request id, a referer and a query value as sentinels, which no answer or log line may echo; sentinels match however they're spaced, cased or percent-encoded; a log line may hold only the allowlisted fields, each with a value of its own shape; the state's ids, guessed ids and malformed ids may appear in no log line; an answer decided before any lookup (no session; Studio without its role) is exempt from T7's "same as missing" rule only for those statuses; test numbers are in the synthetic `+22600` range (T60).
- **Left for slice 6:** sentinels in request bodies and pickup or sign-in codes in log lines come with its first write route and its codes.
- **A fresh check of those fixes** (a third subagent, on `f8a363e`): pino's own log fields (`level`, `time`, `pid`, `hostname`) are pinned to the process's own values and a repeated key fails the line, so a handler can't hide a value under their names; names also refuse U+061C, U+200E and U+200F anywhere, and characters that show nothing (soft hyphen, zero-width ones, word joiner, invisible operators, Hangul fillers, the blank Braille pattern) at either end, U+FE0F excepted since it ends an emoji; a failure at a migration's commit or at the ledger gives the database's error code only; `localhost` is taken as 127.0.0.1 without a lookup, and port 0 is refused; the over-long-id test runs on a route with an id; a matrix row with ids and no state where the database answers is a finding.
- **For slice 8b:** before `ops` first migrates `monbro-dev`, run `SELECT pg_has_role(r, 'monbro_app', 'MEMBER') FROM unnest(ARRAY['anon', 'authenticated', 'service_role', 'authenticator']) AS r` there after the bootstrap: the membership check counts chains through grants without INHERIT or SET, so a Supabase grant of one of those roles into `postgres` would refuse the bootstrap though no rights flow. `ci`'s image has no `authenticator`.
