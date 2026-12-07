# Stage 0, slice 6: phone sign-in, sessions, Studio's second factor

Branch `api/st0-identity`, from `main` at `b223a6e`. Lane: api. `docs/plans/stage-0.md` section 3, slice 6; `docs/plans/stage-0-signin-contract.md`, "For slice 6".

## Goal

The contract's nine slice-6 operations built on the API, against Postgres, through the authorization module and the privacy matrix:
- `POST /v1/auth/code`, `POST /v1/auth/verify`, `POST /v1/auth/second-factor/enrollment`, `POST /v1/auth/second-factor/verify`, `POST /v1/auth/refresh`, `POST /v1/auth/sign-out`;
- `GET /v1/me`, `PATCH /v1/me`;
- `GET /v1/studio/overview` (S01, its counts zero in Stage 0).

With spec §32's limits, answers that never say whether an account exists, `dev`'s test numbers, Studio's TOTP second factor, and the staff-grant script that `ops` runs from slice 8b.

Sources: spec §2, §18, §19, §26, §28, §32; ux §04; T1, T6, T7, T9, T13, T21, T54, T57, T60; ADR-008, ADR-011, ADR-016, ADR-031.

## Versions, read on 7 December 2026

No new dependency. Node 26's `node:crypto` gives HMAC-SHA256, AES-256-GCM, `timingSafeEqual` and random bytes; TOTP is RFC 6238 over RFC 4226, written here in 40 lines and checked against the RFC's own test vectors (SHA-1). Fastify 5.12.8, postgres.js 4.2.0 and TypeBox 1.4.8 as slice 5 pinned them.

## The contract

- `CodeRequest.installation_id` and `SecondFactorEnrollmentRequest.installation_id` become required, as PR #9 promised for this slice: Studio sends them on all four calls since PR #11 (`d4858d3`). Their descriptions drop "optional until"; `openapi.json` is rewritten; the contract's and mock's tests move with them; Studio's smoke tests already send it.
- Nothing else in the contract changes.

## Tokens and secrets

- **Opaque tokens, stored only as a keyed hash** (ADR-008): an access token, a refresh token and a second factor's token are 32 random bytes in base64url behind a prefix (`mba_`, `mbr_`, `mbf_`); the database keeps `HMAC-SHA256(SESSION_KEY, token)` only. Every request looks its access token up, so sign-out and a revoked session stop it at once; no signed token outlives its session.
- **Codes:** six digits, from `crypto.randomInt`, kept as `HMAC-SHA256(SESSION_KEY, challenge id · code)`, compared in constant time. A database leak alone gives neither a code nor a token.
- **TOTP secrets:** 20 random bytes, kept encrypted with AES-256-GCM under `TOTP_KEY`, with the account's id as associated data, so a secret copied to another row doesn't decrypt.
- **The secrets the API reads** (slice 8b sets them on `dev`, generated inside an `ops` run without being printed, as `docs/plans/stage-0.md` section 5 says): `SESSION_KEY` and `TOTP_KEY`, each 32 random bytes in base64url (anything shorter is refused at start); `DEV_TEST_CODES`, `dev` only (`+226XXXXXXXX:NNNNNN` pairs, comma-separated, chosen by the founder). `prod` refuses to start with `DEV_TEST_CODES` set, and without an SMS provider (FQ11), so it can't run with test numbers or send nothing.

## Limits and lifetimes (spec §32: "Limit OTP attempts and resends")

Decided here (security parameters, not product decisions; recorded in the PR):

| What | Value | Answer past it |
|---|---|---|
| A code's life | 10 minutes | CODE_EXPIRED |
| Between two codes for a number (the resend timer) | 60 seconds | RATE_LIMITED, `retry_after_seconds` to the second |
| Codes per number | 5 an hour | RATE_LIMITED until the hour that began with the first is over |
| Wrong tries per number, across codes | 5 an hour | The fifth answers CODE_INVALID with `attempts_left: 0`; then the code stops working (CODE_EXPIRED) and new codes wait for the window (RATE_LIMITED) |
| Codes per installation | 10 an hour | RATE_LIMITED |
| A second factor's token | 10 minutes, one sign-in | UNAUTHENTICATED |
| An enrolment's secret | expires with its token | UNAUTHENTICATED (the token has expired too); sign in and enrol again |
| The enrolment window `ops` opens | 12 hours | STATE_CONFLICT |
| Wrong second-factor codes per account, across sign-ins | 5 | the account is locked until `ops` unlocks it (RATE_LIMITED, with no `retry_after_seconds`: no wait ends it) |
| An access token | 15 minutes | UNAUTHENTICATED: refresh |
| An app session's refresh token | 30 days, renewed at each refresh | UNAUTHENTICATED: sign in again |
| A Studio session | 12 hours from its second factor, refresh or not | UNAUTHENTICATED |
| A refresh retried with the same token from the same installation | 30 seconds, while its successor is unused | the same new session; any other reuse revokes the whole session |

- A right code resets the number's wrong tries; it doesn't give codes back.
- **Recovery:** each window ends by itself; the staff-grant script's `unlock` clears a number's limits and an account's second-factor lock. So when someone spends the founder's tries, the founder waits an hour, or runs `unlock`.
- **No limit per address in this slice.** `dev` sends no SMS at all (only its listed test numbers get a code, which the founder already knows), so there's no cost to guard yet; the SMS-cost guard and any per-address limit come with the provider (FQ11), weighed then as PR #9's plan asks. Studio passes on no caller address, and needs no limits of its own for now (the coordinator tells the web lane).
- RATE_LIMITED and every code answer are the same for every number: the code request never looks an account up, and the verify looks one up only after a right code (T21).

## The database: `db/migrations/0004_sign_in.sql`

Every table with row-level security and no policy (T15); instants `timestamptz` with no defaults (the clock is the API's, T1); ids opaque (`app.id`).
- `app.sign_in_code`: the challenge (`chl_…`), the number, the installation it's bound to (nullable: a code without one never verifies, and none is asked for any more), the code's keyed hash, created, expires, and when and why it stopped (`used`, `replaced`, `tries`). One live code per number (a partial unique index).
- `app.sign_in_limit`: per key (`phone:+226…` or `installation:<uuid>`), the window's start, its codes, its wrong tries, the last code's time.
- `app.session`: the account, `client` (`app` or `studio`), the installation, created, `ends_at` (a Studio session's 12 hours; none for the app), revoked and why.
- `app.session_token`: the keyed hash (primary key), its session, `access` or `refresh`, issued, expires, spent (a refresh token once swapped).
- `app.studio_role`: an account's Studio roles, granted and revoked by `ops`, kept for audit (one active per account and role).
- `app.studio_second_factor`: per account, the encrypted secret once enrolled, the pending one with its expiry and token, the enrolment window's end, the last time step used (no code twice), the failures and the lock.
- `app.second_factor_token`: the keyed hash, the account, the installation, issued, expires, spent.

## The API

- **Configuration** (`services/api/src/auth/config.ts`): the keys and the environment's rules above, read once by `main.ts` into `Deps.auth`; tests pass their own.
- **The SMS adapter** (`auth/sms.ts`, ADR-008): `send(number, code)`. `dev`: the listed numbers' codes come from `DEV_TEST_CODES` and nothing is sent; any other number gets a random code that's never sent, with the same answer. Tests: a recording adapter. No provider until FQ11.
- **Commands** (`auth/sign-in.ts`, `auth/sessions.ts`, `auth/second-factor.ts`), each one transaction under T54's order: the locks in one fixed order (the number's limit, then the installation's, then the code; a session's row before its tokens), then the clock (T1), then the writes, then the answer.
- **The session check** (`authenticate` in `auth/sessions.ts`): a `preValidation` hook on every operation the contract doesn't mark public, so before the request is validated, reads `Authorization: Bearer`, looks its keyed hash up, and makes the actor (slice 5's `Person` or `StudioStaff`) from the session and the database: no header, an unknown, expired or revoked token, or a session past its end, answers UNAUTHENTICATED, the same for each. A person's grants are empty until Stage 1's merchant tables.
- **Handlers:** each operation's, through `decide` (`account.own` for `/v1/me`; `studio.call` with the declaration's `studioRoles` for the overview) and the projections, with new audiences: `self` (Me, Session, SignInStep, CodeChallenge, SecondFactorEnrollment) and `studio` (StudioOverview).
- **`PATCH /v1/me`:** the authorization module first, so a Studio session gets UNAUTHENTICATED whatever it sent; then `If-Match` with the version read; an older one answers VERSION_CONFLICT with `current_version`; a missing or malformed one, INVALID_REQUEST naming `If-Match`. Interests: no category exists before Stage 1's catalog, so any id answers NOT_FOUND (`param: interest_category_ids`) and `[]` clears.
- **Logs** keep slice 5's one line per answer: no number, code, token, installation id or challenge id ever (T13), checked by the leak scanner.

## The staff-grant script (`services/api/src/ops/staff.ts`)

`pnpm --filter @monbro/api ops:staff <command> <number> [role]`, as `monbro_app`, run by `ops` from slice 8b (which adds the workflow and its `tools/ops/` wrapper):
- `grant <number> <role>`: creates the account if the number has none (Studio's sign-in creates none), grants the Studio role, and opens the enrolment window if the account has no second factor;
- `revoke <number> <role>`;
- `reset-second-factor <number>`: removes the factor, revokes the account's Studio sessions, and opens the window again;
- `unlock <number>`: clears the number's code limits and the account's second-factor lock.
Each prints what it did without the number (its last two digits only) and refuses a number outside `+226` and eight digits.

## The privacy matrix

- The world makes real accounts and sessions: the three Studio roles leave `PENDING` (`studio.support`, `studio.finance`, `studio.admin`), each with an enrolled second factor and a Studio session; the buyers get app sessions. Each request uses a fresh session of its role, planted as a sentinel, so sign-out revokes only its own.
- Rows for the nine operations, each cell named: the auth steps answer the same to every role (they're public); `getMe` and `updateMe` answer the buyer's own profile, UNAUTHENTICATED to a guest and to a Studio session; the overview answers each Studio role, FORBIDDEN to the app's sessions and UNAUTHENTICATED to a guest.
- The harness sends a body when a state gives one, and `If-Match` for versioned operations; the values a state plants (a number, an installation, a name only its role may read back) join the sentinels, and a code or a challenge joins those no log line may carry. A public operation may answer UNAUTHENTICATED only where the contract declares it, for a credential of its own (a second factor's or a refresh token).

## Tests first

- `services/api` (no database): `auth/totp.test.ts` (RFC 6238's SHA-1 vectors; the window of one step each way; the URI's form), `auth/tokens.test.ts` (prefixes, length, keyed hashes, constant-time compare), `auth/config.test.ts` (short keys refused; `DEV_TEST_CODES` parsed, refused in `prod`, refused outside `+226`), `auth/seal.test.ts` (AES-GCM round trip; another account's associated data refused), `auth/sms.test.ts` (`dev`'s test numbers: fixed codes, nothing sent).
- `tests` (`test:db`, against Postgres as `monbro_app`, with the fake clock; the files under `tests/src/identity/` share `kit.ts`, which builds the API with fresh keys and a recording SMS adapter, and removes every account it made):
    - `identity/sign-in.test.ts`: a code for any number with the same answer; the resend timer, codes per number and per installation, wrong tries across codes and their reset, expiry, replacement, single use; an unknown challenge; the code bound to its installation; an app sign-in creating the account once, under a race of two verifies;
    - `identity/studio.test.ts`, PR #9's list: wrong, expired and rate-limited codes at `client: studio` answer the same status and body (bar `request_id`) for a staff number, a buyer's number and a number with no account; a right `studio` code for a non-staff number answers FORBIDDEN and writes no account and no session; a code or token from another installation fails, and so does one with none; a request or enrolment without `installation_id` answers 422; a role revoked between the code and the second factor answers FORBIDDEN, and a token from another installation answers UNAUTHENTICATED before the role is looked at; enrolment only inside the window, a new secret voiding the old, the lock after five failures, no code used twice in its step, the session's 12 hours;
    - `identity/sessions.test.ts`: the access token's 15 minutes; refresh rotation, the 30-second retry, reuse revoking the family, another installation revoking it; sign-out; a Studio session not refreshed past its end;
    - `identity/me.test.ts`: the profile with Mes zones and `profile_complete`; `PATCH` with `If-Match`, its conflict, interests; another account's never reachable; the number only as its last two digits;
    - `identity/staff.test.ts`: the script's four commands, the window, and what it prints;
    - `identity/recovery.test.ts`: someone spending the founder's tries and codes; the window, then `unlock`, lets the founder sign in.
- `test:privacy`: the matrix as above; the scanner's audiences `self` and `studio`.

## Not in this slice

- `PUT /v1/me/zones` (Stage 1, with the geography's lists); account recovery and deletion flows (spec §32; with Stage 2's support cases); the SMS provider (FQ11); `ops`'s workflow (slice 8b).

## Done when

`ci` is green; the privacy and security review is done, with every finding fixed or answered.
