#### 2026-12-27 15:48 UTC · api · api/st6-plans-read · PR #472

**Did:** the test « puts two hundred sales in one payout » (`tests/src/money/payouts.test.ts`) writes 20 sales, has the database count its tables, then writes the other 180. `docs/LIMITATIONS.md` says why, in the row it already had.

**Why:** `main`'s `ci` stopped on it at its 20-second limit (run 52129622280, job `database-1`, at `0d62b86ad`, which changes Studio alone); it had taken 19.7 s in run 52121805934 and 2 to 6 s in seven others. PostgreSQL plans on what it last counted of its tables, once a minute. When that count fell just after another file had emptied them, it expected one row everywhere, and `app.check_payout` (`db/migrations/0066_payouts.sql`), run once for each sale put in a payout, compared each of the 200 sales with every order. Reading by indexes, which the test already asked for, doesn't prevent it: both plans use one.

**Verified:** in the session, with the plans written by `auto_explain`. The whole file on a new database, the tables counted while empty just before this test: 14.1 s before, 5.0 s after; 5.3 s with no such count. All 53 tests pass; lint, types and format.

**Not verified:** how long it takes on GitHub's machines when the count falls at that moment, until it does.

**Decisions and questions:** the server isn't changed. Once the tables are counted, preparing a payout of 200 sales takes 0.4 s in the session and recording its payment 0.9 s, well inside the 8 seconds a statement may take; real tables are counted within a minute, long before a shop has 200 sales to be paid. The check still reads a payout's 200 sales once for each of them: making it read each sale once is noted for Stage 8's measures.

**Next:** `ci`, then the merge on the coordinator's go; then joining and paying (`api/st6-join`).
