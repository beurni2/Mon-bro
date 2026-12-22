#### 2026-12-22 21:06 UTC · api · api/st2-review-average · PR #283

**Did:** Merged `main` at `8c8e5aa` (PR #284, the lockfile's security fix; the app lane's PRs #279 and #281) into this branch. Recorded PR #284's number, approval and merge. `docs/LIMITATIONS.md`'s row on that fix now says that any `pnpm add` undoes it, as the app lane saw.

**Why:** This branch's `ci` failed at `audit` alone, on the advisory PR #284 answers.

**Verified:** The merge conflicted only in `docs/journal/api.md` and `docs/progress/api.md`, both kept; against `main`, the branch still changes only `services/api/src/storefront.ts`, the contract's two descriptions, `tests/src/counter/storefront.test.ts`, the storefront's plan and documents. `python3 tools/ci/ci_steps.py audit` passes with the merged lockfile. Before the merge, `ci` 51163713581 and `web` 51163713340 were green on PR #284's `9f4c7c6`.

**Not verified:** `ci` on this commit; `main`'s runs at `8c8e5aa`, still going.

**Decisions and questions:** None.

**Next:** `ci`; the founder's card for PR #283; the coordinator's go, after the web lane's PR #282; the squash; tell the web lane once it's on `dev`. Then the CI-configuration PR that lets the workspace's settings hold the two lockfile fixes.
