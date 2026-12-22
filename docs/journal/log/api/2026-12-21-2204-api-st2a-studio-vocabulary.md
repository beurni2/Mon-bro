#### 2026-12-21 22:04 UTC · api · api/st2a-studio-vocabulary · PR none

**Did:** Merged `main` at `628624f` (the app lane's PR #254 and PR #257, `plist` 5.2.2 in the lockfile). The journal and progress conflicts keep both sides' facts; the state records PR #257's merge and holds its follow-ups, and section 4 has this PR's row. No code of this branch changes.

**Why:** `ci` 50905405951 on `1ccb870` failed at `audit` alone, on the advisory PR #257 fixes; its `postgres` (the database and privacy suites), `tools` and `guards` jobs passed. A second PR of one lane merges `main` in (`CLAUDE.md`, "The journal").

**Verified:** In the session after the merge: `pnpm install --frozen-lockfile`, the root typecheck, `ci_steps.py audit`, `format:check`, `journal_check.py --branch` and `--all`, `ci_config_guard.py`, `log_numbers.py`.

**Not verified:** The suites again on the merge commit, which its `ci` runs; `main`'s own runs on `628624f`, in progress.

**Decisions and questions:** None.

**Next:** `ci` on this commit; the PR; the journal-only commit with its number; the founder's card.
