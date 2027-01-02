#### 2027-01-02 06:15 UTC · web · web/st7-public-plan · PR none

**Did:** A Plan d'achat's public page (W04), `/plan-achat/<id>`: the product and its condition, « Prix souhaité », « Plan lancé par Ben », how many want it, the zones, until when, that joining costs nothing and where in the app, « Partager », then the shops' offers, each with the way to its own page. A closed plan says so first and invites nobody. The picture its link shows, from the founder's template. Shared pieces moved out of W01 and W03. `docs/plans/stage-7-web.md`, section 3, says the small departures. Recorded PR #628's merge.

**Why:** Slice 2 of `docs/plans/stage-7-web.md`, which the founder approved on 2027-01-02 at 05:46 UTC (ADR-116).

**Verified:** `apps/site`: 162 unit tests, the whole browser suite (88 tests), `tsc`, eslint, prettier, the copy lint. Every fixture is an answer the contract allows, and carries members, zone choices, a phone and reporters that no page, picture, source or header may hold. A fresh read, 15 points, then a second, five: each fixed, but the picture of a closed plan keeps « Voir le plan dans Mon Bro », as approved. Every state read at 390, 320 and 1280 points and at 200 % text, the picture beside its template.

**Not verified:** `ci` and `web`. Nothing against a real server: on `dev` the plans' switch is closed.

**Decisions and questions:** None new. A plan's end has its hour on its last day; past a hundred offers the page says that only the first are here.

**Next:** `ci` and `web` green, its PR, the founder's approval of the page and the picture, the merge on the coordinator's go; then `web/st7-studio-plans`.
