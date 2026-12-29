#### 2026-12-29 20:22 UTC · api · api/st6-shop-details-contract · PR none

**Did:** the contract and the mock for what a shop adds to a product in its own words, a note of 300 characters or a recording of 30 seconds: `createShopRecording`, `getShopRecordingUpload`, `getShopRecording`, `reportShopDetails` (`packages/contracts/src/operations/shop-details.ts`, `schemas/shop-details.ts`) and Studio's `listStudioDetailsReports`, `getStudioDetailsReport`, `getStudioDetailsRecording`, `decideStudioDetailsReport` (`support.ts`); `details` in `BranchProductLine`, `BranchProductSave`, `BranchProductSaved`, `BuyerOffer`, `BranchOffer` and the new `ComparedPrice`; `StudioOverview.details_reports`; new examples, none changed. Their fields per audience (`services/api/src/authz/projections.ts`), the scanner's list for `ComparedPrice`, without `details` until the server sends them. `saveBranchProduct` refuses `details` for now (`contradiction`, `services/api/src/branch-product-page.ts`). ADR-092, FQ157, a line in T14 and in T70, the plan.

**Why:** the founder asked for it at 19:41 UTC and chose « Build it, shown at once » at 19:50 UTC on the app lane's card. The app builds its pages from the contract while the server is written.

**Verified:** in the session: the contract's tests (2,381), the shapes, lint and types of every package that reads the contract (the API, the tests, Studio, the site, the app); `tests/src/catalog/product-page.test.ts`, « names the part that contradicts another… », with the refusal of `details`; the whole privacy matrix and leak scanner. A fresh reader found eight points and answers were checked by them: above all, a recording Studio took off could have come back with the shop's next save, and the server would have dropped `details` silently until its own branch.

**Not verified:** nothing of the server, which doesn't exist yet; nothing on `dev`.

**Decisions and questions:** ADR-092 (a recording is never a public file; each change makes new details), FQ157 (what a shop may say, how long a recording is kept).

**Next:** PR #575 first (the founder's card, the slot, the read on `dev`); then `main` merged in here, `ci`, this branch's pull request; then `api/st6-shop-details`: migration 0108, the save, the worker's check of a recording, the reads, the reports.
