#### 2026-12-26 06:49 UTC · api · api/st4-waiting-decisions · PR none

**Did:** Stage 4's slice 8e (`docs/plans/stage-4-paid-decisions.md` section 8), migration 0069. While only the partner can say whether a shop was paid for a sale (a payout on its way, or one it contradicted itself about), an administrator's decision to give the buyer their money back is recorded (`app.waiting_decision`, `recordDecision` in `services/api/src/case-decisions.ts`) and moves nothing. The partner's word on that payout makes the job `case_decision.apply` due, by message or by record (`PAYOUT.heard`, `services/api/src/money/payout-word.ts`); it locks the case, then the order, and ends the case as a decision made then would (`endCase`): the shop owes, or its share gives the money back. In the contract, `waits_for_payout` in a preview, `decision_waiting` and the step `decision_recorded` in Studio's case. Also records PR #420's merge.

**Why:** FQ128 and ADR-077: Studio needn't come back to a case the day the partner answers, and no money moves on a guess (T34).

**Verified:** in the session, on `main` at `e1809c3`:
- The slice's own suites: `support/waiting-decisions` 29, `support/paid-decisions` 22, `db/waiting-decisions` 6, `money/debt-random` over 30 made-up runs, in which decisions wait for payouts.
- Besides them, 689 tests of the database, the cases and the money; unit tests of `services/api` 784, `packages/contracts` 2,349, `packages/domain` 289, `tools/ops` 312, Studio 1,566; Studio's 797 own examples against the contract.
- Twelve faults planted one at a time, all caught.
- The whole privacy matrix and the leak scanner, with a decision that waits whose three texts are planted.
- Two fresh readings: section 4 of `docs/journal/api.md` says what they found.

**Not verified:** on `dev`: a decision there needs a payout sent, which needs the founder's yes.

**Decisions and questions:** While a decision waits, Studio writes to the shop but asks it nothing: a question gives two days (FQ128), and the decision may be applied before. A payout the partner goes on contradicting keeps the decision waiting until a person settles it, in slice 9.

**Next:** `ci`, the PR and its merge; then `api/st4-reconciliation` (migration 0070).
