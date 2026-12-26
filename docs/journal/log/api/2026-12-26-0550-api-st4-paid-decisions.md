#### 2026-12-26 05:50 UTC · api · api/st4-paid-decisions · PR none

**Did:** The test « puts two hundred sales in one payout » (`tests/src/money/payouts.test.ts`) no longer depends on when PostgreSQL last counted its tables: its connections read by indexes (`appSql` takes a test's own settings, `tests/src/database.ts`), and its two hundred sales are written in one transaction. What it checks is unchanged. `docs/LIMITATIONS.md` has the cause.

**Why:** `ci` 51903333057 stopped on it, at its 20 seconds (job `database-1`, `b18bccab5`; 1,325 other tests of that part passed). The test isn't this branch's: it took 2.2 s on `main` at `e989b03a2`, 15.3 s at `7cf47a404`, 8.1 s on this branch's first commit and 24.1 s on its second, for the same rows. A connection keeps the plans it made while the tables were nearly empty, and the journal's own check then read a whole table for each line.

**Verified:** in the session: that test in 4.6 to 5 s, alone and after the refunds' and cases' files on the same database, where it had taken 12 s with the tables counted a quarter of the way; the payouts' file whole, 53 tests; `tsc`, ESLint, Prettier.

**Not verified:** on `dev`, as the entries before this one say. No server code changed.

**Decisions and questions:** None. On a real database the count follows the rows within a minute; the journal's check with a large journal belongs to the measures before the pilot (Stage 8).

**Next:** `ci`, the PR and its merge; then `api/st4-waiting-decisions` (migration 0069).
