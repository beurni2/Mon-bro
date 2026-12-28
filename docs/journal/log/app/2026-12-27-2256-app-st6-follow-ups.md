#### 2026-12-27 22:56 UTC · app · app/st6-follow-ups · PR #486

**Did:** PR #486 opened for this branch, with its number in the lane's state, PR table and progress. The end of `main`'s runs after PR #482 recorded here.

**Why:** ADR-037 (the PR's number goes in the journal); `docs/GITHUB.md`, the loop.

**Verified:** `ci` is green on `d4a843181`: 5,334 tests of the app in 133 files, and every other job. On `main` at `adb0a9bcb` (PR #482), `ci` 52179399998 passed; deploy-dev 52179399812 stopped once, at `migrate`, because GitHub's checkout timed out before anything ran; its failed jobs were run again once, and `migrate`, `deploy-api`, Studio, the site and the probe passed.

**Not verified:** The pictures: this branch's `app` run is under way. On `dev`, or at a counter with two phones.

**Decisions and questions:** None.

**Next:** Read the pictures, fill in the PR's evidence, then the founder's approval at the head and the coordinator's slot. Once it's on `main`, tell the api lane: its next slices use the two words.
