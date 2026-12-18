#### 2026-12-18 09:31 UTC · api · api/st2-receipt-terms · PR #203

**Did:** At the coordinator's ask (09:17 UTC), fixed `main`'s failed log check on this branch: `main`'s `ci` run 50260529552 (after the app lane's PR #202, `8b8c1c5`) failed at `tests/src/counter/reservations.test.ts` "shows six digits its digest matches…", because the pickup code 929963 appeared by chance inside pino's `time` (`1797583929963`). New `tests/src/logs.ts` `logText` reads each log line without `time`, `pid`, `hostname` and `reqId`, each only when the line has it once with pino's or the server's own value (`tests/src/privacy/scanner.ts` `LOG_FIELDS`, now exported, and `topLevelKeys`); otherwise it reads the line whole. Six log checks use it: `reservations.test.ts` (2), `requests/requests.test.ts`, `pro/merchants.test.ts`, `support/accounts.test.ts` and `identity/sign-in.test.ts`, which dropped three of the fields by hand.

**Why:** None of those fields carries a request's value (`services/api/src/app.ts`: `requestIdHeader: false`, `genReqId` makes a random id; pino's clock, process and host), but their digits can match a planted value. The check stays as strict on everything a handler logs (T13).

**Verified:** On a fresh database: the five changed test files 130 of 130, the scanner's tests 23 of 23; root typecheck and lint. A throwaway check of `logText`: a code inside `time` alone is not found; a code in the message or another field, a repeated `reqId` or `time` carrying one, a `pid` not this process's, and a line that isn't JSON are all still found. One fresh review: one should-fix (a field logged twice under a bookkeeping name hid its value), fixed as above; one nit (an import's place), left.

**Not verified:** `ci` on this commit; the whole DB and privacy suites (only the scanner's export and the tests changed since they passed on `980da5b`).

**Decisions and questions:** Folded into PR #203 rather than its own PR, as the coordinator allowed; the founder gets a new card at this head.

**Next:** `ci` on this commit, `mergeable_state` and a trial merge, the founder's new card; merge only once the coordinator says `8b8c1c5`'s `deploy-dev` is green (`docs/journal/api.md` section 1, Next 2).
