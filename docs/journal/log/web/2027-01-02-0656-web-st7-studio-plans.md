#### 2027-01-02 06:56 UTC · web · web/st7-studio-plans · PR none

**Did:** Plans d'achat in Founder Studio (S05): under « Activité du marché », the plans going on and those that ended, to read; under « Signalements », those somebody reported, with why and since when; one plan's page, with what everyone sees of it, its account by the masked reference, the offers that answer it and its reports, never who sent them; and an admin's decision, kept or removed for good, checked first, on the version and the reports the page read. « À traiter » counts them (S01). A Plan d'offre says which Plans d'achat it answers (S06), but to finance. Reviews, messages and shops' details keep their decisions; a conflict now repeats the typed reason only when the form is gone. The sentences of a reported request (`moderation`) moved from `strings/studio.json`, which every page downloads, to `strings/studio.details.json`, which the pages of reports alone do: adding a product had reached 206.03 KB of scripts.

**Why:** Slice 3 of `docs/plans/stage-7-web.md`, which the founder approved on 2027-01-02 at 05:46 UTC (ADR-116, FQ186).

**Verified:** `apps/studio`: 1,833 unit tests, the whole browser suite (1,124 tests), `tsc`, eslint, prettier, the copy lint. Each page under its 206 KB of scripts. Every fixture is an answer the contract allows. Every state looked at, at 1280 and 390 points, the main ones at 320 and at 200% text. Two fresh reads by a subagent: 13 points, then three.

**Not verified:** `ci` and `web`. Nothing against a real server: it doesn't serve these lists yet (`api/st7-moderation`).

**Decisions and questions:** None new. The product's photographs aren't shown in Studio, and at most five offers stand beside a decision (written in the plan). For the api lane, no hurry: whether each of a plan's zones is still open, so that Studio can say why nobody may join.

**Next:** `ci` and `web` green; after PR #633 and `api/st7-moderation`, `main` merged in, its PR, the founder's approval, the merge on the coordinator's go.
