#### 2026-12-26 10:39 UTC · api · api/st4-reconciliation · PR none

**Did:** `settled_by_partner`, the contract's example of a payout the partner didn't have at first (`packages/contracts/src/fixtures/studio-settlements.ts`), is settled on 25 November again, as on `main`. The first commit had moved it to the 26th.

**Why:** Studio's own test of S12 reads that date from the example (`apps/studio/e2e/statements.spec.ts:382`), so `ci`'s `studio-4` failed on the first commit: 1 of its 234 tests. The page was right; the example had changed under it, and that file is the web lane's.

**Verified:** in the session: the contract's 2,349 tests, and Studio's own pages of statements and payouts played against the new example.

**Not verified:** as in the entry before.

**Decisions and questions:** On the server a payout that its statement lacks is settled by a later statement, never by the partner's record alone. The example's date doesn't show that; the web lane is told, and it can follow once that test doesn't name a day.

**Next:** `ci`, the PR and its merge; then `api/st4-give-back` (0071).
