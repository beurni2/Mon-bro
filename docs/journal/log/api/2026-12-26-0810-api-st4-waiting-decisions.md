#### 2026-12-26 08:10 UTC · api · api/st4-waiting-decisions · PR none

**Did:** Two corrections, of what stopped `ci` 51915440814 on `d56deea`.

- `services/api/src/money/payout-reads.ts`: `payoutRows` and `heldSaleRows` work out their sales once (`WITH … AS MATERIALIZED`), instead of leaving PostgreSQL free to do it again for each order. The answers don't change.
- `tests/src/privacy/world.ts`: `drawnBeside` replaces `readsAsAnother`. A planted sum worked out from two others is drawn again only when it holds a number or a code that is planted, and none drawn later is in one. `harness.test.ts` has three tests of it.

**Why:** `database-1`: a payout of two hundred sales took 3 to 6 s to read whenever the tables had been counted at a bad moment, and a preview and a sending read it several times (`docs/LIMITATIONS.md`, the last row). `privacy`: my correction of 07:23 refused every sum that could hold any number, not one that is planted. Beside about one amount in ten hardly another then passed, so the drawing went on for as long as the job, inside a transaction the other two parts waited for.

**Verified:** On this branch's code: `payouts`, `payout-reads`, `payout-races`, `branch-money`, `payout-cases`, `script`, `waiting-decisions`, `paid-decisions`, `payout-doubts` (203 tests), `payout-random` 1 to 20; the two hundred sales 16 times with the tables counted every 1 and 4 seconds (4.4 to 8.3 s, no statement over 0.5 s; before, up to 13 s); the whole privacy matrix, its three parts side by side, the longest in 10 minutes beside other tests; `harness.test.ts` three times (31 tests); eslint, prettier, the type checks. The scanner, its whitelists and the matrix's rows don't change.

**Not verified:** Nothing on `dev`: it has one payment and no payout.

**Decisions and questions:** None.

**Next:** `ci` on this commit, then the pull request.
