#### 2026-12-22 07:15 UTC · web · web/st2a-frames-case · PR none

**Did:** Slice 6.4b: S04's support case, a reported review and a reported message rebuilt from handoff 4's part 8 (F12 to F33, with R03; it holds the plan's 6.4c too). The case's hold is a card across the page and "Retrait suspendu" a badge under its title; its history, decision and appeal follow their frames; a step changed meanwhile, in doubt, refused or on a case gone each has its page. A reported review and a reported message share one decision and one card once decided; the messages' queue is one card a report, in three columns. The plan's section and table, nineteen inventory rows, this lane's state, audit row, PR table and progress. #268's merge and `main`'s runs recorded.

**Why:** The founder said to rebuild this lane's screens from handoff 4 (23:42 UTC on 2026-12-20); part 8's second set of frames comes after #268's.

**Verified:** On `main` at `f3e6746`: `web` (50995406127) green. Here: Studio typecheck, eslint, copy lint (0 findings), Vitest 1,176 of 1,176; the whole smoke suite, 474 of 474, on this branch from `main` at `f3e6746`. Each frame compared with its shot at 1280 and 390 points when the part was built. A fresh subagent's review: ten findings, all fixed. `pnpm run format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`.

**Not verified:** `main`'s `ci` (50995406026), `deploy-dev` (50995406292) and `app` (50995405975) on #268, still running. This push's `ci`, `web` and `app`. On `dev`: a case's page needs the founder's signed-in check.

**Decisions and questions:** None. What stays different from a frame, and why, is in the plan's section and each inventory row.

**Next:** This push's runs, then this branch's PR and the founder's card.
