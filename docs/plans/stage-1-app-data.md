# Stage 1, slice 2 (app): the data layer

Written on 8 December 2026 by the app thread, from `docs/plans/stage-1-app.md`, section 2, slice 2. Branch `app/st1-data`, from `main` at `91876cf`.

## Goal

Every Stage 1 screen after this one reads and writes through one layer, built here before any screen needs it:
- one client for the contract's operations;
- the session's tokens, refreshed once for every request that finds them expired;
- the server's time with every answer (T1);
- the contract's errors read the same way everywhere, an inaccessible object read as a missing one (T7);
- every command with its idempotency key and, where the contract asks, `If-Match` (T54);
- a cache that keeps the account's lists readable offline with the time of their last refresh (T52), and holds nothing private it shouldn't (T13);
- the Lab's states rendered from fixtures, never the network.

No screen changes in this slice, and no Lab state is added: the screens that read through this layer come in slices 3 to 7.

## Versions, read from the installed packages on 8 December 2026

- `@tanstack/react-query`, `@tanstack/react-query-persist-client` and `@tanstack/query-async-storage-persister` 5.108.6. 5.108.7 was published at 08:32 UTC today, inside pnpm's minimum release age, which `pnpm-workspace.yaml` doesn't relax (T58). tanstack.com doesn't resolve from the session, so the API was read from the packages' own type definitions (`persist.d.ts`, `PersistQueryClientProvider.d.ts`, `onlineManager.d.ts`, query-core's `DehydrateOptions`).
- `@react-native-async-storage/async-storage` 2.2.0 and `expo-network` ~58.0.6, both in SDK 58's `expo/bundledNativeModules.json`, so Expo Go has them (T61). The Expo Go check (`scripts/expo-go-check.mts`) confirms it on every run of `pnpm test:app`.

## How it's built (`apps/mobile/src/api/`)

- **`http.ts`, one request.** Stage 0's `post` (`src/session/api.ts`) generalised: any method; the path's parameters encoded; the query; JSON in and out; `TIMEOUT_MS`; an answer that isn't JSON or isn't the expected shape (a captive portal's page) is `unavailable`, never a crash. Every answer carries the server's time: the body's `server_time` where the contract gives one, else the HTTP `Date` header the server sends. A request never logs a body, a header or a token (T13). Stage 0's sign-in calls stay as they are.
- **`session.ts`, the bearer token.** Each request takes the stored access token. A 401 starts one refresh (`POST /v1/auth/refresh`, with the refresh token and the installation's id) that every request waiting on a 401 shares; the new tokens are saved before any request uses them, then each request is sent once more. A refresh the server refuses with 401 means the session was revoked, recovery included (T21): the phone signs out (`SessionProvider`'s local sign-out) and the cache is emptied. A refresh that fails offline leaves the tokens as they were, and the request answers `offline`. The contract's 30-second grace for a lost refresh answer (ADR-008) covers a retry with the old refresh token.
- **`failures.ts`, the contract's errors.** One `Failure` type: `offline`; `unavailable` (5xx, garbled); `signedOut` (a session revoked); `missing` (NOT_FOUND, which the server already answers for what isn't the caller's, T7); `forbidden` (the caller's role lacks the action, T20); `versionConflict` with `current_version`; `idempotencyMismatch`; `stateConflict`; `stockConflict` with `available`; `rateLimited` with the server's wait; `invalid` with `param`; and the contract's domain codes by name (`ZONE_NOT_ACTIVE` and the rest). Each screen maps a failure to its own copy in its own slice, as `src/screens/failures.ts` does for sign-in.
- **`commands.ts`, writes.** A command is made once when the person starts the action, with its idempotency key (`expo-crypto`'s `randomUUID`), and keeps it across every retry of that action; a new action makes a new command (T54). A versioned write sends `If-Match` with the version read. A command is never queued offline (docs/TECH-DESIGN.md section 4; T52): TanStack's mutations run with `networkMode: "always"`, so offline they fail at once as `offline` instead of pausing and replaying, and mutations are never persisted. `useOnline()` (from `expo-network` through TanStack's `onlineManager`) lets a screen disable a command offline with the reason.
- **`cache.ts`, the persisted cache.** One `QueryClient`, persisted in AsyncStorage under one versioned key (`mb.cache.v1`; the buster changes when the shape does, so an older preview's cache is dropped: SP1's shared store). Each query's data is kept with the server's time of its answer, which the offline banner shows (T52). Only the query keys on `PERSISTED` are saved; a key not on it (an upload ticket with its signed URL, anything with a document, a code or a token) never reaches the disk. Errors are never persisted. The cache lives for 7 days on the phone, then is dropped.
- **`keys.ts`, query keys.** Every key starts with its kind: `["me"]`, `["localities"]`, and for Espace Pro `["branch", branchId, …]` or `["merchant", merchantId, …]`, so a branch's data can be found and removed.
- **Purging.** Sign-out empties the cache in memory and on the disk, before the next screen draws; signing in empties it too, so an account never sees another's (and a guest's public lists go with it). A revoked session does the same. When `GET /v1/me/pro` answers, every query of a branch or merchant it no longer lists (a grant revoked, a branch removed) is removed at once.
- **The Lab.** `src/lab/LabData.tsx`: a `QueryClient` seeded with the fixtures by `setQueryData`, whose query functions throw, never fetch, and which persists nothing. The Lab's route wraps every state in it.

## Tests, written first (`apps/mobile/tests/`)

- `api-http.test.ts`: the path's parameters encoded; the query; `server_time` from the body, else `Date`; a non-JSON answer is `unavailable`; a thrown fetch is `offline`; a timeout is `offline`.
- `api-session.test.ts`: three requests that find the token expired make one refresh and are each sent once more with the new token, saved first; a refresh refused with 401 signs out once and empties the cache; a refresh offline leaves the tokens and answers `offline`.
- `api-failures.test.ts`: each contract code to its failure, with `current_version`, `available`, `param` and the server's wait.
- `api-commands.test.ts`: a retried command keeps its key; a new command gets a new one; `If-Match` carries the version; a command offline fails at once as `offline` and is never paused; no mutation is persisted.
- `api-cache.test.ts`: only `PERSISTED` keys reach AsyncStorage, never an upload's; sign-out and sign-in empty memory and disk; a lost branch's queries are removed when `GET /v1/me/pro` no longer lists it, other branches' kept; a restored cache gives the data with its server time (the offline read); a cache with an older buster is dropped.
- `lab-data.test.tsx`: a state reading a seeded query renders without a single fetch.

## Decisions (the PR flags each)

- The responses' shapes are checked by small guards in the app, as in Stage 0, not by TypeBox at run time: `@monbro/contracts` stays a development dependency (its types only), because its entry point carries the OpenAPI builder and the fixtures, which a phone's bundle shouldn't. The tests check each guard against the contract's own examples.
- The persisted cache lives 7 days. The specs set no figure; Stage 1's data (the profile, zones, Espace Pro's set-up and stock) is the account's own, and stays labelled with its last refresh.
- The server's `Date` header gives an answer's time when its body has no `server_time`, to the second.

## Not built here

The screens (slices 3 to 7), and so the copy for each failure; the banner's words and format (B04 / Données anciennes, slice 4); the guards for each operation beyond `getMe` and `getMyPro`, which each slice adds with its screens.
