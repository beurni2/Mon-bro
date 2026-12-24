#### 2026-12-24 22:17 UTC · api · api/st3-price-checks · PR none

**Did:** Stage 3's slice 10 (`docs/plans/stage-3-price-checks.md`): the worker's daily draw (`services/api/src/price-check-jobs.ts`), `listStudioPriceChecks`, `getStudioPriceCheck`, `recordStudioPriceCheck` (`services/api/src/price-checks.ts`), and the shop's `withdrawal` in `listBranchPrices`. Migration 0056: `app.price_check`, the rule's word `withdrawn` (`app.price_lines`), a guard against reserving at a price taken down. Every operation of the contract is now served (`PLANNED` is empty). T24's words gain the check. Recorded the merge of PR #352.

**Why:** spec §19, §35 (S05): an independent sample of the day's prices, checked at the counter; one not honoured leaves buyers' pages at once (FQ120).

**Verified:** `tests/src/studio/price-checks.test.ts` (the draw, the lists, each result, the races on real connections), `tests/src/db/price-checks.test.ts`, the privacy matrix with a price only its check hides; 399 of 399 in the session: the checks, the prices, the reservations, the alerts, the savings, the favourites, the worker's and the shops' own; the matrix's own file, the scanner and the harness, 55 of 55; 47 faults put in one at a time, each caught (two of them once their checks were added). Speed: with 5,000 current prices in 300 shops, the draw takes about 0.1 s (0.18 at worst); Studio's list of the day, 6 ms; a hundred results, 25 ms; one check, 5 ms; a buyer's comparison, 7 ms, as before. Two fresh reviews: fifteen findings, each fixed with its test or answered.

**Not verified:** nothing of it on `dev` before its merge; the draw needs a day there.

**Decisions and questions:** none new. FQ118 names no hour: the draw is at ten in Ouagadougou. A check stays a day while the shop confirms the same amount again. T24's words need the founder's own approval.

**Next:** `ci`, the PR, its approval, the squash; then the guidance's words and voice in Le Prix du Jour (`docs/plans/stage-3-api.md` section 13).
