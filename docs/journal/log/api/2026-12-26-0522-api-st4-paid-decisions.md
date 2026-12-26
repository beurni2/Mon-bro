#### 2026-12-26 05:22 UTC · api · api/st4-paid-decisions · PR none

**Did:** A debt says what's left of it: `left_xof` beside `owed_xof`, in `BranchFinances.debts`, `BranchCase.debt` and `StudioCaseMoney.debt`, always sent (`debtShown`, `services/api/src/money/shop-debts.ts`). It replaces `returned_xof`, which this branch had added and no screen reads. It's optional in the contract until the app's and Studio's own examples carry it.

**Why:** the app lane read 21 answers of this server through its pages. All fit, but once the shop had given back a part, no answer said what was left of one debt, and neither the app nor Studio takes a sum away itself (T38). The web lane needs only `left_xof` too.

**Verified:** in the session: `money/shop-debts` 37, `support/paid-decisions` 22, `support/recovery` 13; the whole privacy matrix and the leak scanner again, no finding; unit tests of `services/api` 784, `packages/contracts` 2,349, `tools/ops` 312, Studio 1,566 and its 797 examples; the app's typecheck and its 123 tests of a shop's money and cases. The 21 answers were made again for the app lane.

**Not verified:** on `dev`, as the entry before this one says.

**Decisions and questions:** None.

**Next:** `ci`, the PR and its merge; then `api/st4-waiting-decisions` (migration 0069).
