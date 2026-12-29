#### 2026-12-29 23:23 UTC · web · web/st6-details-reports · PR none

**Did:** Studio's part of a shop's own details on a product (ADR-092): « Détails de produits signalés » in S04, its list and one report, and their count on « À traiter ». The shop's words are quoted; its recording is asked for at the press and played in the page; an administrator keeps the details or hides them, with a reason, through the reported messages' decision. The list and the decision are shared with the messages' pages (`src/report-queue.ts`, `report-decision.tsx`, `report-steps.ts`). Records PR #581's merge.

**Why:** The founder, 2026-12-29, 19:41 and 19:50 UTC: a shop may write or record something of its own on a product, shown at once, with a way to report it and Studio able to take it off. Plan: `docs/plans/stage-6-studio-shop-details.md`.

**Verified:** `apps/studio`: 1,768 unit tests, `tsc`, eslint, prettier, the copy lint; the whole browser suite, on the contract's mock. Two fresh reads, each point fixed or answered.

**Not verified:** `ci`. A real recording: the tests' browser plays no AAC, so it plays a silent file the test writes; one is heard on `dev` once the api lane's `api/st6-shop-details` is there.

**Decisions and questions:** None. ADR-092 and FQ157 are the api lane's.

**Next:** `ci` green, its PR; its merge once the server's part is on `dev`.
