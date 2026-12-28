#### 2026-12-28 10:41 UTC · app · app/st6-plan-lines · PR none

**Did:** `main` taken in at `c5b10d387` (PR #513, the api lane's `plan_cancelled` among a refund's reasons), and the app's own copy of that word dropped (`apps/mobile/src/api/payments.ts` `RefundReason`). The plan says so (`docs/plans/stage-6-app-plan-lines.md`).

**Why:** The contract names every reason of a refund now. A copy kept beside it would hide a change to it.

**Verified:** 249 tests pass here: the payments, their words, the contract's examples, the stock history and the savings. The whole suite is `ci`'s. Types, ESLint and Prettier pass.

**Not verified:** The pictures: the `app` run follows the push.

**Decisions and questions:** None.

**Next:** `ci` on this branch, then its PR.
