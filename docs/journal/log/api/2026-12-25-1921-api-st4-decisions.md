#### 2026-12-25 19:21 UTC · api · api/st4-decisions · PR none

**Did:** Stage 4's slice 7, part 2 of 3 (`docs/plans/stage-4-disputes.md` section 7), migration 0063. An administrator previews what each end of a dispute would move, then decides (`services/api/src/studio-decisions.ts`): supplied as agreed, and the money is no longer held by it; or given back, and all that's left of the payment is owed to its buyer (`giveBack` in `money/paid-orders.ts`). The buyer contests the first, and the shop's side opens again; the shop contests the second (`appealBranchCase`), on its side alone; each is answered. Studio's queue says each case's `problem`. Records PR #406, merged as `eef214b`; on `main`: `ci` 51832891344 and `deploy-dev` 51832891329 passed. For the app lane, sample answers of a payment and of its cases, from the session's own server (project files, `app/wip/st4/gateb/dev-answers/`).

**Why:** spec §17, §19; FQ71, FQ125, FQ128; T9, T41, T43: a dispute ends by a decision whose sums nobody types, and neither side learns that the other contested.

**Verified:** in the session, on `main` at `eef214b`: - `tests/src/support/decisions.test.ts` (30 new), and the money, cases, database, uploads and Studio suites: 904 tests passed. Unit tests: `services/api` 777, `packages/domain` 289, `tools/ops` 312, `packages/contracts` 2,342, Studio 1,548.
- The privacy matrix, its catalog and demand parts, and the leak scanner passed with the four new routes in them.
- 59 faults planted one at a time: 50 caught at once, 7 by tests completed since; the other 2 change nothing that can happen, because a payment given back leaves the shop no share to hold or to date.
- Migration 0063 ran on an empty database and on one filled under 0062.

**Not verified:** the new routes on `dev`, where deciding needs a dispute somebody reports; a decision while a payout is on its way or after one, which slice 8b brings.

**Decisions and questions:** none new. A question that a decision cut short is asked again before money goes back, and the contract now says so. One open dispute for a sale counts those open or looked at again, so a shop's appeal may wait beside one.

**Next:** `ci`, the PR and its merge; then `api/st4-recovery` (migration 0064).
