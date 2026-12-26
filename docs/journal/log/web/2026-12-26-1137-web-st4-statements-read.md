#### 2026-12-26 11:37 UTC · web · web/st4-statements-read · PR #425

**Did:** Recorded this branch's pull request, #425, in the lane's state, its PR table and its progress file.

**Why:** `ci` (51939170991) and `web` (51939170974) were green on `27c8a35`, so the pull request could open.

**Verified:** Both runs; the screenshots on `evidence` under `web/st4-statements-read/27c8a35/web/`; `log_numbers.py`, `journal_check.py --branch` and `--all`. The `privacy` job of that `ci` failed once and passed as it was: `tests/src/privacy/harness.test.ts` (« is in none drawn after it ») fails by chance, about one run in eight as measured, and stopped `main` too (51939778862); the cause went to the api lane, whose test it is.

**Not verified:** `ci` on this commit, which only changes the journal.

**Decisions and questions:** None.

**Next:** the api lane's PR for statements and differences goes first and brings that test's correction; then `main` merged in here, `ci` green on that commit, and the squash on the coordinator's go, on the founder's standing approval of recommended merges (until 18:00 UTC today).
