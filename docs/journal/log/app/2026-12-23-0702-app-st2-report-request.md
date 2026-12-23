#### 2026-12-23 07:02 UTC · app · app/st2-report-request · PR #297

**Did:** Opened PR #297 at `a99f0ea` and gave its number to the state, the audit rows and the PR table (`docs/journal/app.md`) and to `docs/progress/app.md`.

**Why:** The journal names every PR (ADR-037).

**Verified:** `ci` 51265164626 passed on `a99f0ea`. On #294's merge (`de0d087a5`), `main`'s `ci` 51264425367, `deploy-dev` 51264425372 and `app` 51264425504 passed. This branch's `ci` 51265164626 failed at its first attempt, in `tests/src/privacy/matrix.test.ts` (`listCatalogProposals`, a route this branch doesn't touch): a proposed product's random barcode, drawn from the digits 0 to 5, can hold a planted phone number's (checked with the scanner's own `foundIn`); its `postgres` job, run once more, passed. The cause and a fix (digits 1 to 5) went to the api lane, whose tests these are.

**Not verified:** The Android shots of `a99f0ea` (`app` run 51265164613), under way.

**Decisions and questions:** None new.

**Next:** Read those shots beside the frames and against `main`'s, put them in the PR's Evidence, then the founder's card and the coordinator's go.
