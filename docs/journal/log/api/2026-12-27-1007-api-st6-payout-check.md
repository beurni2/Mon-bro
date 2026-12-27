#### 2026-12-27 10:07 UTC · api · api/st6-payout-check · PR none

**Did:** migration 0078: `app.share_in_payout`, which refuses at the commit any movement of a share on its way but its payout's own, finds the sale's one line first and adds its share up once. As it was written (0066), the database could begin with the payouts on their way and add up a share for each sale of each. The rule is the same. A row in `docs/LIMITATIONS.md`. Recorded: PR #459's merge, and the reading of Le Prix du Jour's 75 sentences.

**Why:** `main`'s `ci` went past a test's 20 seconds at `e10ac47` (52085288094: 23 seconds, 6 to 8 on the runs before). Nothing was wrong in the sums, but the time grew with the sales in a payout and with the payouts sent together.

**Verified:** `tests/src/db/payouts.test.ts`'s new test counts the sums: 5 for one movement with the old function, 1 with the new. The money's tests around payouts, debts, refunds and corrections. Plans logged with `auto_explain`: the check no longer shows among the statements over 15 ms, in five situations. A fresh reader's comparison of the two functions on 23,413 random movements found no difference.

**Not verified:** on `dev`, whose tables hold a handful of sales.

**Decisions and questions:** None. The plan's units take migration 0079, its publication 0080.

**Next:** `ci`, the pull request, its merge on the coordinator's go; then the contract's second part.
