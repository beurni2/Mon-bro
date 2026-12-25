#### 2026-12-25 00:03 UTC · api · api/st3-contract-guidance · PR none

**Did:** `tests/src/studio/price-checks.test.ts`, « is made again when it's gone, one open at a time, and is the worker's own »: settles the jobs other files left before it runs the worker, with the line `tests/src/catalog/images.test.ts` has. Found, traced and written by the thread that makes merges faster (ADR-074).

**Why:** the test works at most 200 due jobs to reach the draw's. After files that leave more, it never reaches it. The whole suite in one run hid that, because others settle the jobs before it; `ci`'s split of the database tests in two showed it (run 51688385825, `database-1`).

**Verified:** with 260 older jobs due first, the test fails without the line (the draw is never reached) and passes with it. Its whole file, 20 of 20. It still makes the job and sees the worker do it.

**Not verified:** `ci` on this commit; the split itself, which is the other pull request's.

**Decisions and questions:** None. A new database test that runs the worker settles other files' jobs first: a file's neighbours change as files are added.

**Next:** `ci`, the PR, the founder's card, the squash after the app lane's PR #354; then the server of the search in words (`docs/plans/stage-3-price-guidance.md` section 3).
