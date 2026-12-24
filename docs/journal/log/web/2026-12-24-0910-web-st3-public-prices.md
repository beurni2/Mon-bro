#### 2026-12-24 09:10 UTC · web · web/st3-public-prices · PR none

**Did:** A shop's public page (W03) shows the prices it confirmed in the last 24 hours: each with its photograph's place, its name and exact pack, the amount and when it was confirmed, the three latest first and the others in place, without a script. None reads « Aucun prix récent », and prices the page can't read « Prix indisponibles ». The page follows F20's plain column, closed and restricted shops included. Records PR #336's merge (2026-12-24, 09:08 UTC, `649ccea5b`, at `1979684d2`).

**Why:** Stage 3's plan (`docs/plans/stage-3-web.md`, slice 3; spec §21), approved by the founder at 04:31 UTC on 2026-12-24. It doesn't wait for the API: an answer without `prices` reads as none, as before.

**Verified:** `tsc`, `eslint`, the unit tests (66), the copy lint, `format:check`; the site's browser suite, whole, 21 of 21, on this tree; the pictures read at 1280, 390, 320 and 390 with text at 200 %. Two fresh reviews, of the whole and of the changes made since; every finding fixed or answered in the PR.

**Not verified:** A real shop's prices on `dev`: the API doesn't serve them yet. `main`'s runs on `649ccea5b` (`ci` 51552284877, `web` 51552284794, `deploy-dev` 51552284770) were going.

**Decisions and questions:** The confirmation's day is written where the frame has « aujourd'hui », which a page left open would make false (T48). No question.

**Next:** `ci` and `web` green, the PR, the founder's card; then `web/st3-followed-packs` (2, below), whose routes answer on `dev` since #334.
