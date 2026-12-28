#### 2026-12-28 04:03 UTC · app · app/st6-sign-out-told · PR #498

**Did:** PR #498 opened for this branch, with its number in the lane's state, PR table and progress. How `main`'s runs after PR #495 ended, recorded here.

**Why:** ADR-037 (the PR's number goes in the journal); `docs/GITHUB.md`, the loop.

**Verified:** `ci` is green on `a175fdacf` (52219660522): 5,382 tests of the app in 134 files, and every other job. `main` at `b5c63abf0` (PR #495): the `privacy` job started again passed at 03:53 UTC, so `ci` 52217419751 is green and the finding was the chance `docs/LIMITATIONS.md` describes; deploy-dev 52217419902, started again once at 03:58 UTC, passed `migrate` and `deploy-api` at 04:01 UTC.

**Not verified:** On a real phone.

**Decisions and questions:** None.

**Next:** The approval at this branch's head and the coordinator's slot; then `app/st6-plan-lines`, once the api lane's `api/st6-studio` is on `main`.
