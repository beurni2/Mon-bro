#### 2026-12-25 07:26 UTC · api · api/st4-posting-rules · PR none

**Did:** Stage 4's slice 4a, the money journal's rules (`docs/plans/stage-4-posting-rules.md`). `packages/domain/src/money/posting.ts`: `posting(held, event)` gives the balanced lines of each event of `docs/plans/stage-4-api.md` section 4, worked out from what the debit holds (`balances`), and refuses what it can't have. `refunds.ts`: a refund's state `cancelled`, which frees its amount; `independent.py` and `arbitraries.ts` follow. `docs/INVARIANTS.md` T41 says when a refund is cancelled. Records PR #376's merge.

**Why:** ADR-076's journal needs one place that says which accounts an event moves, tried before a table holds it. Alone in its PR, as every change to `packages/domain`'s money (`docs/plans/stage-4-api.md` section 5).

**Verified:** in the session: `packages/domain`'s 289 tests, types and lint. `posting.test.ts` holds the spec §16 example franc for franc, each way a payment goes wrong by hand, the refusals, and generated histories of three payments on ten courses with anything in between. A fresh payments auditor found one serious fault (a payment taken back, written off, then a dispute won: owed twice) and five lesser points; all corrected. 22 faults planted one at a time: each is caught.

**Not verified:** nothing calls the rules yet, so no database entry was made with them (slice 4b).

**Decisions and questions:** none new. What an approved correction of a difference posts is slice 9's. T41's text is for the founder's approval with this PR.

**Next:** `ci`, the PR and its approval; then `api/st4-journal` (migration 0058) and the contract's part 3.
