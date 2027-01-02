#### 2027-01-02 07:40 UTC · web · web/st7-plan-words · PR none

**Did:** Before a zone or a city opens or closes (S01), a product is archived or merged (S02), or « Plans d'achat » is turned on or off (S14), Studio says how many Plans d'achat it touches (`open_buying_plans`) and what becomes of them, in plain words. Nothing where the server sends no count or none, nor for a zone of a closed city, where nothing changes yet. A switch at a zone, a merchant or a shop says that its shops alone stop, and no longer counts buyers; its confirmation says the same. An archived product is no longer offered for a new Plan d'achat either, which the page now says. The merge's « Demandes et offres ouvertes » reads « Ce qui est encore ouvert ». The sentences of a reported request (`moderation`) moved from `strings/studio.json`, which every page downloads, to `strings/studio.details.json`, which the pages of reports alone do, so that each page stays under its 206 KB of scripts (`web/st7-studio-plans` makes the same move).

**Why:** Slice 4 of `docs/plans/stage-7-web.md`, which the founder approved on 2027-01-02 at 05:46 UTC (ADR-116), before slice 3, which waits for the api lane's reports and removal on `dev`.

**Verified:** `apps/studio`: 1,806 unit tests, the whole browser suite (1,106 tests), `tsc`, eslint, prettier, the copy lint. Every fixture is an answer the contract allows. The four new states looked at, at 1280 and 390 points. Two fresh reads by a subagent: fourteen points, then four.

**Not verified:** `ci` and `web`. Nothing against a real server: it doesn't count them yet.

**Decisions and questions:** None new. A merged product whose condition (new or used) the one kept doesn't take leaves a Plan d'achat that no shop can answer: not said, as for the requests beside it.

**Next:** `ci` and `web` green, its PR, the founder's approval, the merge on the coordinator's go.
