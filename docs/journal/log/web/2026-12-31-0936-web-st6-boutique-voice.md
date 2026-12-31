#### 2026-12-31 09:36 UTC · web · web/st6-boutique-voice · PR none

**Did:** W03 says what a shop says of itself under its address card: its words, quoted, and a button that plays its recording, asked for at the press through `/boutique/<public_id>/voix`. Neither for a shop that says nothing, or a closed one. The page also says once, from the browser, that a person opened it (`/boutique/<public_id>/visite`, `recordStorefrontVisit`). The outlined button's words are forest for a button as they were for a link, grey until the page's script is there. The tests' browser reaches no address but this machine's. The inventory gets W03's three states and S04's report without a product, which the api lane's PR #599 brought. The journal records PR #596.

**Why:** The founder's « Mes boutiques », 2026-12-31, §9.1 (« optional boutique voice presentation ») and §10 (`profile_views`). Plan: `docs/plans/stage-6-web-boutiques.md`.

**Verified:** `apps/site`: 135 unit tests, `tsc`, eslint, prettier, the copy lint; the whole browser suite, 63 tests, on the test double. Two fresh reads, each point fixed. Without the rule on coming back, its test counts four visits instead of one. PR #596's page read on `dev`.

**Not verified:** `ci`. A real recording (AAC), and an iPhone: on `dev`, once this is deployed.

**Decisions and questions:** None new: ADR-099 and ADR-101. Coming back to the page, or refreshing it, isn't another visit.

**Next:** `ci` green, its PR, the founder's approval.
