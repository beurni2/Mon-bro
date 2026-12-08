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
- **`session.ts`, the bearer token.** Each request takes the stored access token. A 401 starts one refresh (`POST /v1/auth/refresh`, with the refresh token and the installation's id) that every request of that session waiting on a 401 shares; the new tokens are saved before any request uses them, then each request is sent once more. Every request is tied to the session it started under by the store's generation (`src/session/storage.ts`: one write at a time, a new generation at each sign-in and sign-out): a request whose session was signed out or replaced meanwhile is never sent again, a refresh's tokens are saved only into the session they renew, and only that session can be ended. A refresh the server refuses with `UNAUTHENTICATED` means the session was revoked, recovery included (T21): the phone signs out (`SessionProvider`'s local sign-out) and the cache is emptied; any other refusal, a 401 without the contract's body among them, ends nothing. A refresh that fails offline is tried once more at once, inside the contract's 30-second grace for a lost refresh answer (ADR-008); if that fails too, the tokens stay as they were and the request answers `offline`. Secure storage that can't be read sends the request as a guest's; a refresh whose tokens can't be saved reads as `unavailable`.
- **`failures.ts`, the contract's errors.** One `Failure` type: `offline`; `unavailable` (5xx, garbled); `signedOut` (a session revoked); `missing` (NOT_FOUND, which the server already answers for what isn't the caller's, T7); `forbidden` (the caller's role lacks the action, T20); `versionConflict` with `current_version`; `idempotencyMismatch`; `stateConflict`; `stockConflict` with `available`; `rateLimited` with the server's wait; `invalid` with `param`; and the contract's domain codes by name (`ZONE_NOT_ACTIVE` and the rest). Each screen maps a failure to its own copy in its own slice, as `src/screens/failures.ts` does for sign-in.
- **`commands.ts`, writes.** A command is made once when the person starts the action, with its idempotency key (`expo-crypto`'s `randomUUID`), and keeps it across every retry of that action; a new action makes a new command (T54). A screen holds it with `useCommand()`: `key()` gives the same key until the server has answered the action (a receipt or a refusal on its merits), and keeps it after `offline` or `unavailable`. A versioned write sends `If-Match` with the version read. A command is never queued offline (docs/TECH-DESIGN.md section 4; T52): TanStack's mutations run with `networkMode: "always"`, so offline they fail at once as `offline` instead of pausing and replaying, and mutations are never persisted. `useOnline()` (from `expo-network` through TanStack's `onlineManager`) lets a screen disable a command offline with the reason.
- **`cache.ts`, the persisted cache.** One `QueryClient`, persisted in AsyncStorage under one key (`mb.cache.v1`). Its buster names the cache's shape, the API and the session's tag (a random `cache_tag` made at sign-in and stored with the session, or "guest"), so a cache saved for another account, another API or another preview sharing Expo Go's store (SP1) is dropped at launch, never shown; `DataProvider` restores the session's own cache before any query runs, and again when the session changes. Each query's data is kept with the server's time of its answer, which the offline banner shows (T52). Only queries whose key has one of `PERSISTED`'s whole shapes are saved, and only with data: a query whose refetch failed keeps its last answer on the phone, saved as that answer with its time. The cache lives for 7 days on the phone, then is dropped; a cache too large for its row sheds its oldest queries (`removeOldestQuery`).
- **`keys.ts`, query keys.** Every key starts with its kind: `["me"]`, `["localities"]`, and for Espace Pro `["branch", branchId, …]` or `["merchant", merchantId, …]`, so a branch's data can be found and removed. `PERSISTED` lists whole shapes (`["zones", "*"]`), never a whole kind: an Espace Pro list is added by its own slice, by its full shape, with its screen and a test, so an attachment's signed read URL or an offer thread under a branch never reaches the disk by default.
- **Purging.** Sign-out empties the cache in memory and on the disk, before the next screen draws; signing in empties it too, so an account never sees another's (and a guest's public lists go with it). A revoked session does the same. Emptying waits for a restore in progress. When `GET /v1/me/pro` answers, every query of a branch or merchant it no longer lists (a grant revoked, a branch removed) is removed at once; a query answered NOT_FOUND or FORBIDDEN loses its data at once, and so does every other query of its branch or merchant (T7).
- **`ApiContext.tsx`, the client by provider.** Screens take the client with `useApi()` and the cache with `useQueryClient()`, never by import, and build their query and command functions from them.
- **The Lab.** `src/lab/LabData.tsx`: a `QueryClient` seeded with the fixtures by `setQueryData`, whose default query and command functions fail at once, which persists nothing, and an `ApiProvider` whose client sends nothing (`labSend`), so no query or command a screen builds can reach the network. The Lab's route wraps every state in it.

## Tests, written first (`apps/mobile/tests/`)

- `api-http.test.ts`: the path's parameters encoded; the query; `server_time` from the body, else `Date`; a non-JSON answer is `unavailable`; a thrown fetch is `offline`; a timeout is `offline`.
- `api-session.test.ts`: three requests that find the token expired make one refresh and are each sent once more with the new token, saved first; a refresh refused with UNAUTHENTICATED signs out once; a 401 without the contract's body ends nothing; a refresh offline is tried once more, then leaves the tokens and answers `offline`; a sign-out or another account's sign-in during a refresh is never undone, written over, ended or used; unreadable storage sends as a guest; unsaveable tokens read as `unavailable`.
- `api-failures.test.ts`: each contract code to its failure, with `current_version`, `available`, `param` and the server's wait.
- `api-commands.test.ts`: `useCommand` keeps its key through `offline` and `unavailable`, and the next action after a receipt or a refusal gets a new one; `If-Match` carries the version; a command offline fails at once as `offline` and is never paused; no mutation is persisted.
- `api-cache.test.ts`: only `PERSISTED` shapes reach AsyncStorage, never an upload's or a branch's signed URL; a failed refetch keeps the last answer saved; emptying waits for a restore; NOT_FOUND or FORBIDDEN loses the data, with the rest of the branch; a lost branch's queries are removed when `GET /v1/me/pro` no longer lists it, other branches' kept; a restored cache gives the data with its server time (the offline read); a cache of another session, an older shape or past its life is dropped.
- `data-session.test.tsx`: sign-out, sign-in and a revoked session empty memory and disk; a refresh's tokens go only into the session they renew; at launch, the session's own cache is restored and another's dropped.
- `api-online.test.ts`: expo-network's changes reach `useOnline`, connected without the internet as offline.
- `lab-data.test.tsx`: a state reading a seeded query renders without a single fetch.

## Decisions (the PR flags each)

- The responses' shapes are checked by small guards in the app, as in Stage 0, not by TypeBox at run time: `@monbro/contracts` stays a development dependency (its types only), because its entry point carries the OpenAPI builder and the fixtures, which a phone's bundle shouldn't. The tests check each guard against the contract's own examples.
- The persisted cache lives 7 days, belongs to one session (its tag) and one API, and persists only listed key shapes. The specs set no figure; Stage 1's data (the profile, zones, Espace Pro's set-up and stock) is the account's own, and stays labelled with its last refresh.
- The server's `Date` header gives an answer's time when its body has no `server_time`, to the second.

- The stored session gains `cache_tag`, a random id made at sign-in, optional so a session stored by a Stage 0 build stays signed in: it gets one at launch (`tagSession`).
- A refresh lost twice (both tries offline) leaves the old refresh token; if the next try comes more than 30 seconds after the lost one reached the server, the contract treats it as reuse and ends the session (ADR-008), and the person signs in again. That is the contract's rule for a stolen token, kept as it is; the immediate retry makes it rarer.

## The review (8 December 2026)

A fresh subagent reviewed `36aab77` as a privacy reviewer and security engineer: 2 must-fix, 8 should-fix, 7 nits. All are fixed in the next commit, except one nit answered:
- Must-fix: a failed refetch erased the offline copy (now saved as its last answer); the Lab's "never the network" held only for the default query function (now `useApi` and `labSend`).
- Should-fix: requests and refreshes not tied to their session (generations, one write at a time); the saved cache not tied to an account or API (the buster's tag; emptying waits for a restore); `PERSISTED` let every branch and merchant query onto the disk (whole shapes only); an inaccessible branch stayed readable in memory (NOT_FOUND or FORBIDDEN forgets it); any 401 on a refresh ended the session (UNAUTHENTICATED only); secure storage errors escaped (caught); a lost refresh answer not retried inside the grace (once more at once); no helper kept a command's key (`useCommand`, with a test that can fail).
- Nits fixed: `attempts_left` for CODE_INVALID and TOTP_INVALID; `If-Match` capped at ten digits; a path parameter of "." or ".." refused; the persister sheds its oldest queries when the row is full; `useOnline` tested (which found its subscription torn down on every render, now stable); `Request` renamed `ApiRequest`.
- Nit answered: the tokens are read from secure storage on every request rather than kept in memory, so there is one copy of them and the generation check reads the truth; slice 4 measures Home's reads on the emulator and revisits it if they show the cost.

## Not built here

The screens (slices 3 to 7), and so the copy for each failure; the banner's words and format (B04 / Données anciennes, slice 4); the guards for each operation beyond `getMe` and `getMyPro`, which each slice adds with its screens.
