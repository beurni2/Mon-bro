#### 2026-12-28 07:23 UTC · api · api/st6-purchase-ends · PR none

**Did:** Stage 6's slice 7d (`docs/plans/stage-6-purchase-ends.md`): a purchase from a plan ends with its buyer's money. The place ends when the partner takes the payment back or a case returns it, and every page reads the purchase ended from that instant (`services/api/src/reservation-holds.ts`); the worker's `campaign.purchase` then frees the unit (`campaign-end.ts` `endPurchase`). A buyer's open case keeps the counter waiting. The shop reads what its plan brought (`campaign-result.ts`; M15). Migration 0093. The privacy matrix now opens a plan's payment by itself in Studio (`getStudioPayment`). Recorded: PR #503's merge.

**Why:** until now money that went back after the close left its purchase ready to collect (spec §12, §13, §17; F10, F14; T25, T34).

**Verified:** in the session, on this tree: `tests/src/pro/campaign-purchase-ends.test.ts`, `tests/src/db/plan-purchases.test.ts` and `reservations.test.ts`, `campaign-random.test.ts`, the suites of the purchase, the close's money and the cases; the whole privacy step; the server's unit tests, the contract's tests, the app's and Studio's tests on the contract, lint and types. A fresh reader, every finding corrected; each planted fault was caught.

**Not verified:** on `dev`: « Paid joins » stays off there, until the founder's own yes.

**Decisions and questions:** ADR-078's update of 2026-12-27, approved with the PR: whatever ends such a purchase, it ends the same way.

**Next:** `ci`, the pull request, its merge on the founder's card and the coordinator's go; then sample buyers for `dev` (`api/st6-dev-plans`).
