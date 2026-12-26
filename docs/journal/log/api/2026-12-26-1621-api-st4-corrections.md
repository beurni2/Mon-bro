#### 2026-12-26 16:21 UTC · api · api/st4-corrections · PR none

**Did:** Stage 4's slice 9c (`docs/plans/stage-4-corrections.md` sections 3 and 4), migration 0072. One person proposes how a difference ends, and another approves or refuses it (`proposeStudioDifferenceCorrection`, `decideStudioCorrection`): our side kept on the partner's written answer, a payment of another sum matched to its order, a fee, a loss. `services/api/src/money/corrections.ts` works out what each would do, for the read and the command alike; an approval that would do something else than was shown moves nothing. What was settled then stands against the same words of the partner's, and anything else it says opens another difference (`money/differences.ts`); a refund or a payout leaves its doubt once nothing of it differs (`money/instruction-word.ts`). `packages/domain/src/money/posting.ts` has a new event, `money_out_lost`. Also records PRs #427's and #428's merges.

**Why:** spec §16 and §19, F13, FQ127: an accounting difference isn't corrected by one person, and never from a message alone.

**Verified:** in the session, on `main` at `f34d2b3`:
- The slice's own suites on the final code: `money/corrections` 27 tests, `corrections-after` 19, `corrections-again` 37, `db/corrections` 5, and 78 made-up stories of `corrections-random` (42 of them on the final rules), in which the partner says anything of three movements in any order while two people settle what's open.
- `money/statement-random`: 63 made-up weeks in which two people settle, or refuse to settle, whatever differs; 24 of them on the final code.
- Every suite of the database, the cases and the money, 1,330 tests, on the final code.
- Unit tests: `services/api`, `packages/domain`, `tools/ops`, Studio, and the contract's; Studio's own pages of differences, payouts and cases against the changed example.
- The privacy matrix and the leak scanner, whole, with both commands for every role, before the last reviews' corrections, which add no field to any answer; its operations of differences and corrections again on the final code.
- Faults planted one at a time in the newest rules: ten, all caught, one of them after a test of its own was added.
- Six fresh readings, the last reader rereading the answers: section 4 of `docs/journal/api.md` says what they found.
- The web lane read it in Studio on a real local server and found nothing to change on this side.

**Not verified:** on `dev`: a difference needs a made-up payment, which needs the founder's yes. The partner's words come from the simulated partner.

**Decisions and questions:** A loss or a fee waits until the partner's statements have it, and our own refund or payout beside it. What still needs the partner's late word is listed in the plan's section 3, « Known limits ». The case of a payment taken back was this slice's second half: it comes next, on its own (`api/st4-case-corrections`, 0073), and the numbers of the two after it move by one.

**Next:** `ci`, the PR and its merge; then `api/st4-case-corrections`.
