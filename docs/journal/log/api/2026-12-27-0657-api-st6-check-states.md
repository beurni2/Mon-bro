#### 2026-12-27 06:57 UTC · api · api/st6-check-states · PR #456

**Did:** merged `main` at `83cb8f1` into the branch: PRs #451, #452 and #454. The only conflict was the date of `docs/journal/shared.md`'s state; the audit thread's lines there are as `main` has them.

**Why:** PR #452 went first by the coordinator's order, and wrote the same line.

**Verified:** `getMyPro` with #452's transactions: the types of the API and of the tests, `tests/src/pro/branch-checks.test.ts` and `tests/src/pro/merchants.test.ts` against Postgres.

**Not verified:** None.

**Decisions and questions:** the founder approved the pull request at `e9a0300`; the new head needs their approval again (ADR-014).

**Next:** `ci` on this commit, the founder's card, the merge on the coordinator's go.
