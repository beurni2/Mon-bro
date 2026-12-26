#### 2026-12-26 07:06 UTC · api · api/st4-waiting-decisions · PR none

**Did:** corrected one test, `tests/src/money/payout-doubts.test.ts`, that still held slice 8d's rule: a decision to give back, previewed before the partner said that it had paid a payout it first refused, now answers `PREVIEW_STALE` rather than `STATE_CONFLICT`, since the next preview offers it again, waiting for the partner's word (`waits_for_payout`). The test now reads that of both ends, before and after a day of the partner's record.

**Why:** `ci` 51912019890 on `c2600ed` failed in `database-1` on that test alone (1,331 of 1,332 passed). The list of suites played before the push had left that file out; it's in it now, with every other file of `tests/src/money`, `tests/src/support` and the money's `tests/src/db`.

**Verified:** that file's 14 tests and the 29 of `tests/src/support/waiting-decisions.test.ts`, on a fresh database; types, eslint, prettier. No code changed: `git diff c2600ed -- services db packages` is empty.

**Not verified:** the rest again: nothing it reads changed, and `ci` plays it.

**Decisions and questions:** None

**Next:** `ci` on this commit, then its PR.
