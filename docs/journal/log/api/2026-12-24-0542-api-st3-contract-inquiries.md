#### 2026-12-24 05:42 UTC · api · api/st3-contract-inquiries · PR none

**Did:** Declared Le Prix du Jour's contract, part 2 (`docs/plans/stage-3-contract.md` section 2): eighteen operations (`packages/contracts/src/operations/price-inquiries.ts`, `saved.ts`, `studio-prices.ts`), their schemas and examples (`fixtures/price-inquiries.ts`), the error `NOT_FOLLOWED`, each operation in the API's `PLANNED`; `BranchDashboard.price_inquiries`, optional. `DailyProduct.counted_until`, optional, for the app lane: the soonest expiry among the prices its count holds; the prices asked for and the packs kept say the same of the shops they count, and the prices asked for of their private answers (`answers_until`). Recorded the merge of PR #330.

**Why:** Slice 2b of the api lane's Stage 3 plan: the app lane builds B12, M09 and B25 to B27, and the web lane S05, on the mock while the api lane builds the routes.

**Verified:** `packages/contracts` 1,826 tests, `services/api/src/app.test.ts` 11, the site's 58, Studio's 1,175, the API's unit tests 601 and the app's `tests/api-shapes.test.ts`; the app's whole suite runs in `ci`. A fresh review's findings are all fixed (the PR lists them).

**Not verified:** Nothing serves these operations: they answer as unknown paths until their slices.

**Decisions and questions:** No new question. A price a shop confirms again unchanged between Studio's visit and its recording still counts as the one checked. A reservation's two new sources wait for a third part, after the app lane loosens its readers.

**Next:** `ci`, the PR, the founder's card, the squash; then `api/st3-followed-packs`, Stage 3's first slice that serves something.
