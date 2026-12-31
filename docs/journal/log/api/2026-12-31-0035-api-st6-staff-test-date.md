#### 2026-12-31 00:35 UTC · api · api/st6-staff-test-date · PR none

**Did:** `END` in `tests/src/db/staff.test.ts` is 31 December 2126, with a comment that says which clock reads it. It was 31 December 2026, 00:00 UTC. Nothing else in the code. Also recorded here: the merge of the category requests (PR #587).

**Why:** `ci` on `main` (52868487202, at `4b65519`) and on `api/st6-plan-pieces` (52868784623) both failed at 00:20 UTC on « clears its number only once it's closed, and only to nothing »: an invitation meant to be still open had ended, so the database let its number be cleared, as it should. `migrate` and `deploy-api` were skipped, and nothing could merge.

**Verified:** in the session, on Postgres: the file failed before the change, as on GitHub (1 of 6), and passes with it (6). A fresh reader: every assertion is as strong as before, two of them stronger, since an invitation that has ended could be cleared for that reason alone. They read the other tests for a fixed date met by a real clock and found none that a near date breaks.

**Not verified:** the other tests were read for such dates, not run with the clock moved ahead.

**Decisions and questions:** None. The rule in `0012` is right as it is: a number stays until its invitation is closed, by the database's own clock.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; `main`'s `ci` and `deploy-dev`, which also bring PR #587 to `dev`; then `main` into `api/st6-plan-pieces`.
