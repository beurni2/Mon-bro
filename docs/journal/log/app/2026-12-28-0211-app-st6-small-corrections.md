#### 2026-12-28 02:11 UTC · app · app/st6-small-corrections · PR #495

**Did:** PR #495 opened for this branch, with its number in the lane's state, PR table and progress. `main`'s runs after PR #489 recorded here as far as they went.

**Why:** ADR-037 (the PR's number goes in the journal); `docs/GITHUB.md`, the loop.

**Verified:** `ci` is green on `d3876f532`: 5,379 tests of the app in 134 files, and every other job.

**Not verified:** `main` at `bfed86611` (PR #489): `ci` 52205060708 ended cancelled at 02:10 UTC. Its job `database-1` spent eleven and a half minutes in GitHub's checkout and reached its 20-minute limit with no test failed; the other jobs passed. That job runs again since 02:11 UTC, once, and deploy-dev 52205060738 is to run again after it: how both end goes in the next entry. This branch's pictures: its `app` run is under way. Back on a real Android phone.

**Decisions and questions:** None.

**Next:** Follow `main`'s two runs to their end; compare the pictures with those of `app/st6-around` (`8727212`), fill in the PR's evidence, then the approval at the head and the coordinator's slot.
