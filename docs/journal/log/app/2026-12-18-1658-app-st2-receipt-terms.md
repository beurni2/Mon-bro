#### 2026-12-18 16:58 UTC · app · app/st2-receipt-terms · PR none

**Did:** F49's « Garantie » and « Frais » on B24, from the api lane's PR #203 (`77d7fa8`), which made the receipt's `warranty_months` and `fees` required. `apps/mobile/src/api/shapes.ts` `isReceipt` requires both; `src/api/receipt.ts` keeps the months and each fee's label and amount; `src/requests/receiptWords.ts` puts « Frais » (0 F CFA, or each fee by its label) in the forest card before « Reste à payer », and « Garantie » after « Quantité ». The Lab gains `B24-paye-avec-frais` (369 states); the fake API answers each receipt with the reserved warranty and fees. Recorded PR #202's merge (`8b8c1c5`, 08:51 UTC) and `main`'s runs, and Gate A: the founder passed it at 16:29 UTC, and this lane put the report on `evidence` (`89474f7`, `gates/gate-a/gate-a.pdf`). The inventory, the plan (`docs/plans/stage-2-app-receipt.md`, its last section) and the audit rows follow.

**Why:** F49 draws both lines, and the receipt carried neither until PR #203. A receipt is immutable, so both come from the receipt as reserved, never from the offer as it reads since (T72).

**Verified:** In `apps/mobile`: `npx tsc --noEmit -p .`, `npx eslint src app tests fixtures`, the copy lint, Prettier, `CI=1 npx jest --maxWorkers=3` (2 016 of 2 016, 69 suites). `python3 tools/ci/inventory_counts.py`: 444 app states. On `main` at `8b8c1c5`: `ci` 50260529552 (second attempt), `app` 50260529517, `deploy-dev` 50260529480 (second attempt, 09:41 UTC) and `app-preview` 50260598008 passed. One fresh review of the change before this commit: no must-fix, one should-fix and nits, all fixed.

**Not verified:** This commit's `ci` and `app` runs, and its shots beside F49; B24 on `dev` with a fee, which needs an offer with one from the founder's shop.

**Decisions and questions:** A fee's label in the card is « Frais · <label> », or the shop's label alone when it already starts « Frais ». How the card says a fee is already in « Payé au comptoir » goes to the next handoff, with `B24 / Payé avec frais`. On `dev` only, a `redeemPurchase` key answered before PR #203 replays without the two fields, and M17 reads that replay as unreadable (the api lane's known limit).

**Next:** `ci` and the `app` run on this commit; open the PR; a journal-only commit with its number; the Evidence section; `mergeable_state`, a trial merge and the founder's card.
