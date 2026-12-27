#### 2026-12-27 06:01 UTC · api · api/st6-check-states · PR none

**Did:** the new test of `getMyPro` compares a typed map, where it built an untyped object that the lint refuses.

**Why:** `ci` 52064962235's `node` job failed on it (`@typescript-eslint/no-unsafe-assignment`, `tests/src/pro/branch-checks.test.ts`). The lint had been run on the contract's and the API's files, not on this test's.

**Verified:** `eslint` on each code file of the branch, the tests' types, and `tests/src/pro/branch-checks.test.ts` against Postgres. The test checks the same three addresses and words.

**Not verified:** None.

**Decisions and questions:** None.

**Next:** its pull request and the founder's card, once `ci` is green.
