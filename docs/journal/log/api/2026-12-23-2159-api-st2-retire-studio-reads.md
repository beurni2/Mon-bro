#### 2026-12-23 21:59 UTC · api · api/st2-retire-studio-reads · PR none

**Did:** Retired two Studio reads, `listStudioVerifications` (`GET /v1/studio/verifications`) and `listStudioMerchants` (`GET /v1/studio/merchants`): out of the contract, the handlers, the whitelists, the matrix's rows and the tests (`docs/plans/stage-2-retire-studio-reads.md`). The place among those waiting for Studio moves to the list that pages by it (`services/api/src/studio-shops.ts` `placeWaiting`, `cursorWaiting`), and the overview's count of files waiting follows `listStudioShops`' roles, the same two. PR #316's merge and its runs on `main` recorded, green.

**Why:** Since the web lane's PR #315 (`739f6b3`), live on `dev`, no page of Studio asks for either; it said so at 21:39 UTC. A read nothing asks is one more answer to keep private.

**Verified:** On fresh Postgres databases: `studio/shops`, `studio/switches`, `studio/overview` and `pro/studio-verification` (55), the privacy suite's `matrix` and `scanner` (30), `matrix-catalog` 1, `harness` 25; the contract's 1,634, the API's 597 and Studio's 1,179 unit tests, the app's contract guard 40; types, lint, format. Two mistakes put in a copy, Studio's decision accepted as a place and the newest first, each caught. A fresh review: nothing serious, its findings fixed.

**Not verified:** `matrix-demand`, whose first run ended when the session's disk was full (the old test databases' volumes, since removed); `ci` runs it. `app` and `web` on this commit.

**Decisions and questions:** None. Three rows of `design/reference/INVENTORY.md` (S03's two queue states, S14's new switch at a shop) name the retired reads: they're the web lane's, told.

**Next:** `ci`, the PR, the founder's card, the squash. Apart from it, the three models on 75 other sentences from 00:00 UTC on 2026-12-24.
