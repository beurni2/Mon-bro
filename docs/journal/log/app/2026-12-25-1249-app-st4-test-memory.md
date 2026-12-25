#### 2026-12-25 12:49 UTC · app · app/st4-test-memory · PR none

**Did:** set `workerIdleMemoryLimit` to 1 GB in the app's Jest settings (`apps/mobile/package.json`): a test worker that holds more once a file is done is replaced by a fresh one. Recorded PR #389's merge (`edcbd431a`, 12:17 UTC) and `main`'s runs on it.

**Why:** `main`'s `ci` 51783806646 stopped at its first run: in `tests/home-prices.test.tsx`, which PR #389 doesn't touch, a test that takes 0.3 s ran out of its 5 seconds, and 13 of the 14 after it failed. The likely cause: Jest's workers keep every file's memory, and Node pauses them for longer as it grows, here on a machine that also stalled (`docs/LIMITATIONS.md`, 2026-12-25).

**Verified:** the whole suite measured in the session at GitHub's heap size, before (workers up to 3.4 GB, 20 pauses over 0.3 s, the longest 1.3 s) and after (1.7 GB, one pause of 0.4 s). The whole suite with the setting in place: 113 files, 4,217 tests passed in 127 s. On `main`, the same commit's second run of `ci` passed (12:31 UTC), then `deploy-dev` 51783806501, every job (12:40 UTC).

**Not verified:** that memory caused the first run's stop. GitHub's log holds no memory figure; all three workers were silent for 2.4 s in the same seconds, so the machine itself stalled too; and the longest pause measured here, 1.3 s, is about half of what was needed at that machine's speed. A pause or an endless wait put by hand into that test fails the rest of its file in some places and not in others, so the pattern doesn't tell them apart. If it stops again, the next step is to look for a wait in the test.

**Decisions and questions:** none new. One fresh review: nothing to fix in the setting (it reaches the workers, and a file already sent to a replaced worker is run again by the next), four corrections to these words, all made. A test's 5 seconds stay as they are, so a page that becomes slow still fails.

**Next:** `ci`, the pull request, its merge; then `app/st4-app-row` and Gate B's app part.
