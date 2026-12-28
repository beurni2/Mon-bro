#### 2026-12-28 12:33 UTC · web · web/st6-case-kinds · PR none

**Did:** Finished Studio's two cases about a Plan d'offre's purchase, now that the contract has both kinds, and what Studio says of the guided conditions.
- `apps/studio/src/support.ts`, `src/cases.ts`: `ASKED_KINDS` is gone; the list's « Type » offers « Achat non retiré à temps » and « Produit non fourni par la boutique » to every role that reads cases.
- `e2e/cases-purchase.spec.ts` and `e2e/purchase-case-fixtures.ts`: the browser tests written with PR #491 and kept aside until then, on the contract's own examples; 13 rows of `design/reference/INVENTORY.md` have their picture.
- `strings/studio.json`: before « Guidage des boutiques » is turned off, S14 says that shops lose the help with a Plan d'offre's conditions too, and that plans go on without it. `e2e/ai-fixtures.ts` counts that mode in last month's use, and the tests that waited for it no longer step around it.
- Unit tests read the contract's examples in place of the ones made by hand, and `src/corrections.test.ts` now fails on an example Studio can't read.
- Records PR #515, merged on 2026-12-28 at 12:11 UTC (`94e235b55`) at `0acedc1a3`, under the founder's message of 09:04 UTC.

**Why:** The server opens both cases since the api lane's `api/st6-purchase-cases`; the pages were ready, but the list couldn't be asked for them, and their browser tests couldn't run against the contract. The same switch stops the guided conditions since `api/st6-guided-terms`, and Studio must say all that it stops.

**Verified:** 1694 unit tests; `tsc`, ESLint, Prettier, the copy lint; in a browser, `e2e/cases-purchase.spec.ts`, `e2e/cases.spec.ts`, `e2e/cases-money.spec.ts`, `e2e/ai.spec.ts`, `e2e/ai-usage.spec.ts`, `e2e/ai-switches.spec.ts`, `e2e/switches.spec.ts` and the fixtures' check against the contract. Two fresh reviews: twelve points, all but one in the tests, each fixed.

**Not verified:** `ci` on this commit. On `dev`, signed in: no plan is published there yet, so no such case exists.

**Decisions and questions:** None.

**Next:** `ci` green, the PR, its approval.
