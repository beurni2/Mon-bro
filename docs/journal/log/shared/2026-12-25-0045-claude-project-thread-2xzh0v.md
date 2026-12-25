#### 2026-12-25 00:45 UTC · shared · claude/project-thread-2xzh0v · PR none

**Did:** Merged `main` at `ac1f454` (PRs #354 and #356), which brings the fix of `tests/src/studio/price-checks.test.ts`. One conflict, in this lane's state: both sides' facts kept, and the state rewritten. The row in `docs/LIMITATIONS.md` says where the fix is.
**Why:** `ci` refused that test in the parts (51688385825), and the fix couldn't travel in a CI-configuration branch (T58).
**Verified:** Before those two PRs were merged, both parts on a trial merge of this branch with them (`5a958c7`, `66d120c`), each part on a new Postgres in the session: 808 tests in 61 files and 909 in 60, all passing. After this merge, in the session: `log_numbers.py`, `journal_check.py --branch`, guard 1, the ratchet and every `tools/ci/*_test.py` but `BloblessCheckoutTest`, which fails in a session on `main` too.
**Not verified:** `ci` on this merge: it runs on the push. `deploy-dev` as changed, which runs only on `main`.
**Decisions and questions:** None.
**Next:** `ci`, then the PR and the founder's card (`docs/journal/shared.md`, section 1).
