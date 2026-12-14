# Stage 2, before slice 3: a per-account limit on the counted reads (`api/st2-read-limits`)

The api lane's step before slice 3 (journal Next 3), from slice 2c's part 2 privacy review, finding 1: one account can poll a zone's registration counts, since `countCatalogRegistrations` answers as often as it's asked, though its contract says it "may answer RATE_LIMITED, as any read may". Slice 3's `previewIntent` counts a request's eligible branches the same way, so the limit comes first and slice 3 adds its own scope to it. Sources: ai §7.3; cat §8.1; spec §32 (limits, as sign-in's); the contract's countCatalogRegistrations; T1, T6, T7, T9, T54, T59, T73; `docs/plans/stage-2-contract.md` (a small zone's count is the accepted reading); the promise to the app lane of 2026-12-14 01:35 UTC (below).

## 1. What it limits, and what it doesn't

- **Limited:** `countCatalogRegistrations`, per account, in a window of its own: at most **60 reads in 10 minutes**. A buyer composing a request asks for one page of counts per search (at most 20 entries, B05, B07), which the app caches; 60 in 10 minutes is a search every ten seconds for ten minutes. A poller learns a zone's counts at most every ten seconds, and only for its own zones and the zones a request adds.
- **Not limited here:** the public catalog reads (`searchCatalog`, `getCatalogEntry`, `listCatalogBrands`, `listCategories`, `getCategorySchema`), which a guest may make: a per-account limit can't reach a guest, and they count nothing. A per-caller limit for public reads needs the caller's address from Fly's proxy and comes with slice 7's public pages (the storefront's per-caller limits, journal Next). Commands keep their own rules (sign-in's, slice 5's pickup code, slice 6's messages).
- **The value is a default** in one place (`services/api/src/read-limits.ts` `READ_LIMITS`), not a product decision (spec §32 names limits without numbers); it's written in the contract's description so the app lane can rely on it.

## 2. Migration 0022 (`db/migrations/0022_read_limits.sql`)

- `app.read_limit`: `user_id` (an `app_user`), `scope` (`catalog_counts`; slice 3 adds `intent_preview`), `window_started_at` (`-infinity` until the first read), `reads` (≥ 0); primary key `(user_id, scope)`; row-level security on, as every `app` table. Expansion only (T59). Slice 3's migration becomes 0023.
- No history: a row holds the current window's count alone, never which entries or zones were asked about (T73).

## 3. The rule (`services/api/src/read-limits.ts` `takeRead`)

In the read's own transaction, after the caller's session is checked (`ownAccount`, which names the account):

1. lock the account's row for the scope, making it if it doesn't exist (`INSERT … ON CONFLICT DO NOTHING`, then `FOR UPDATE`), as `app.sign_in_limit`'s counters are locked;
2. read the clock after the lock (T1);
3. a window that has passed counts nothing: the read starts a new one (`window_started_at` = now, `reads` = 1);
4. within the window, under the limit: `reads` + 1;
5. at the limit: RATE_LIMITED with `retry_after_seconds`, the whole seconds until the window ends (at least 1), and nothing written.

The limit comes before the read's other checks (an added zone that isn't active, ZONE_NOT_ACTIVE, counts as a read), so a refusal never depends on what was asked. A guest and a Studio session answer UNAUTHENTICATED before any limit, as now. Concurrent reads of one account wait for each other on the row; another account's never.

**The promise to the app lane** (app/st2-command-keys, which reuses an Idempotency-Key after a 429 or a 401): any limit on a command (intents, suggestions, registrations, uploads) answers 429 before the command's transaction or as a refusal inside it, rolled back with its receipt (`services/api/src/command.ts`), never after a commit, and a committed key's replay is never limited. This slice limits a read, not a command; `takeRead`'s comment states the rule for whoever puts it on a command, and the app lane hears of any change before it merges.

## 4. Tests first

- **Database** (`tests/src/db/read-limits.test.ts`): the table refuses a scope it doesn't know, negative reads, an unknown account; row-level security on.
- **The operation** (`tests/src/catalog/read-limits.test.ts`, real Postgres, the server's clock):
    - the 60th read in a window answers, the 61st answers RATE_LIMITED with `retry_after_seconds` the seconds left, and writes nothing (the row still says 60);
    - a window that has passed starts again: the next read answers and counts 1;
    - one account at its limit leaves another account's reads alone;
    - ZONE_NOT_ACTIVE counts as a read;
    - a guest and a Studio session answer UNAUTHENTICATED and make no row;
    - two reads of one account at once, at 59: one answers, one is refused (the row's lock), on real connections (`whileHolding`, as `suggestions.test.ts`'s).
- **Privacy matrix:** `countCatalogRegistrations` gains a last state, "past the account's limit", which plants each caller's row at 60 in the current window: the buyer roles and the merchant staff answer 429 RATE_LIMITED as `self`, a guest and Studio UNAUTHENTICATED; its answer names no entry, zone or count. The scanner's error answer carries `retry_after_seconds` (already on its whitelist for sign-in's).

## 5. For the other lanes

- **App:** countCatalogRegistrations may now answer 429 with `retry_after_seconds` (60 reads in 10 minutes per account); B05 and B07 keep the counts they had and say nothing new until the wait ends (the app's own words, if any, are the app lane's). The promise in section 3 stands.
- **Web:** nothing (Studio doesn't call it).

## 6. Order of commits

1. This plan; the record of PR #135's merge.
2. Tests first, migration 0022, `read-limits.ts`, the handler's call, the contract's description, the matrix's state.
3. A fresh review (privacy and concurrency), fixes, `ci`, the PR.
