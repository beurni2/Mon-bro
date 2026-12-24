#### 2026-12-24 03:56 UTC · api · api/st3-contract-prices · PR none

**Did:** Declared Le Prix du Jour's contract, part 1 (`docs/plans/stage-3-contract.md` section 1): seven operations (`packages/contracts/src/operations/prices.ts`, `studio-catalog.ts`), their schemas (`schemas/prices.ts`) and examples (`fixtures/prices.ts`), each in the API's `PLANNED`; a shop's prices on its public page, the lines to confirm on its Accueil and a pack's state on Studio's entry, all optional. Recorded PR #326's merge, ADR-071's and ADR-072's approval, and the AI test's result.

**Why:** Slice 2a of the api lane's Stage 3 plan, approved with PR #326: the app lane builds M08 and the web lane S02's packs on the mock while the api lane builds the routes.

**Verified:** `packages/contracts` 1,689 tests, `services/api/src/app.test.ts` 11, Studio's, the site's and the app's unit suites (the app's 2,927), the whole typecheck, ESLint on what changed and formatting. A fresh review found three serious points and twelve smaller ones; all fixed or answered.

**Not verified:** Nothing serves these operations: they answer as unknown paths until their slices. `main`'s `ci` on `d7df362` was still going.

**Decisions and questions:** ADR-071 and ADR-072 approved by the founder with PR #326. No new question. The plan's `previewDailyPack` became `previewDailyPackStop`, since following a pack needs no preview (the slice's plan says why).

**Next:** `ci`, the PR, the founder's card, the squash; then `api/st3-contract-inquiries`, the contract's part 2.
