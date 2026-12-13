#### 2026-12-13 20:38 UTC · api · api/st2-suggestions · PR #135

**Did:** Answered a fresh review of `2adf344` (the leak scanner's index; no blocker). `tests/src/privacy/scanner.ts` `indexSentinels`: a sentinel's forms are frozen when it's filed, and filed only once all are normalized; the filed set is a plain `Set`, the index's lifetime (the module's, one per test file) written in its comment, and "kept once" reworded. `tests/src/privacy/scanner.test.ts`: the equivalence test's guard counts the forms the prefix files (found anywhere, and ending the text), not empty ones; new "refuses a form added to a sentinel once it's been scanned, rather than leaving it unscanned".
**Why:** The review's should-fix: a form added to a sentinel after its first scan would have gone unscanned (no code does it today), and a form failing to normalize left its sentinel half filed. Its nits: the `WeakSet` suggested a lifetime the index doesn't have, the test's guard was met by empty forms, a comment overstated. The reviewer's differential fuzz of `scanAnswer` and `scanLogs` against the old loop found the findings identical (about 33,000 compared).
**Verified:** Against a fresh Postgres 17.11 container: `test:privacy` as `ci` runs it, 47 tests in 3 files in 153 s (the matrix 0 findings, its 15-minute limit unchanged); eslint, prettier, `tsc`. `ci` on `2adf344` was still running at this push.
**Not verified:** `ci` on this commit until it runs.
**Decisions and questions:** None.
**Next:** This commit's `ci`; `mergeable_state` and a trial merge; the founder's card for the merge.
