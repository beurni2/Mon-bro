#### 2026-12-26 02:01 UTC · api · api/st4-shop-finances · PR none

**Did:** Stage 4's slice 8c (`docs/plans/stage-4-shop-finances.md`), migration 0067: what a shop reads of its money (M18). `getBranchFinances`, `listBranchBlockedSales`, `listBranchPayouts` and `getBranchPayout` (`services/api/src/branch-money.ts`), for its owner and its finance role, over the sums Studio reads (`services/api/src/money/payout-reads.ts`). A shop may ask about a payout that left: a case about money, `shop_payout`, that finance reads in Studio. A branch suspended by its five switches (S14) is no longer paid: `shopHolds` (`money/shares.ts`) reads it, and a sending takes the switches' lock first. Records PR #415, merged as `1597dc7`; on `main`: `ci` 51873439343, `deploy-dev` 51873439370 and `web` 51873439341 passed.

Two tests that could fail by chance can't any more. The size planted in the privacy matrix (`tests/src/privacy/world.ts`, `CHECKED_SIZE`) sat inside a pickup code on `main` at `ac5df48` (`ci` 51878681868 failed once in its `privacy` job, by chance, and is run again). `payout-random.test.ts` left the partner's answers to chance, so one of a payout's ends could be missing from its ten runs; they now follow each run's number. `payouts_to_send` and `payouts_to_check` are required in the contract, since Studio's own test gives them (PR #416).

**Why:** spec §16, §17, §18; M18, M19, S07; F14; T1, T6, T7, T9, T13, T20, T24, T32, T34, T38, T42, T44; FQ71, FQ125, FQ129. T42 blocks a suspended merchant's payout; #415 looked only at Studio's verdict on its dossier.

**Verified:** in the session, on `main` at `ac5df48`:
- The slice's own suites: `tests/src/money/branch-money.test.ts`, `tests/src/support/payout-cases.test.ts`, `payouts.test.ts`, `payout-races.test.ts` and `shares.test.ts`, 119 tests; `payout-random.test.ts` over 40 made-up runs, and its ten usual ones three times with the same ends.
- With them, the database suites: `src/support` 160, `src/db` 467, `src/studio` 104, and the payments, refunds, payout accounts and payout reads, 273. Unit tests: `services/api` 784, `packages/contracts` 2,349, `packages/domain` 289, `tools/ops` 312, Studio 1,559.
- 38 faults planted one at a time: 37 are caught. The last can't change anything: it takes away a condition that is there for speed.
- The whole privacy matrix, with the four new reads for every role, and the leak scanner.
- One branch with 2,001 sales not paid out yet: its money and its blocked sales each answer in half a second.

**Not verified:** any of it on `dev`: a payout there needs the founder's yes. A real partner's payouts (T44).

**Decisions and questions:** None for the founder. A payout being prepared can't be asked about: its sales may still leave it. A refund the partner confirmed, then denied, still reads « Remboursé » for its buyer: `api/st4-reconciliation` makes it read `to_verify`, with its settlement.

**Next:** `ci`, the PR and its merge; then `api/st4-paid-decisions` (migration 0068).
