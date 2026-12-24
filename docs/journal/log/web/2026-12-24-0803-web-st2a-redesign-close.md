#### 2026-12-24 08:03 UTC · web · web/st2a-redesign-close · PR none

**Did:** Took the last commit's row out of `docs/LIMITATIONS.md`, which is `main`'s again; the reason stands in the test's own comment (`apps/studio/e2e/connection.spec.ts`, `opensTab`). The row comes with the next web pull request.

**Why:** PR #332 and PR #334 each add a row at the same place, GitHub ignores the file's union merge, and a conflict would cost this branch another run and another approval.

**Verified:** A trial merge with PR #334's head (`f7799827d`) is clean; `tsc`, `eslint`, `format:check`, the journal's checks.

**Not verified:** The browser suite on this commit, which changes a comment: `ci` and `web` run it.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's card.
