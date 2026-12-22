#### 2026-12-22 14:22 UTC · web · web/st2a-frames-request · PR none

**Did:** Slice 6.4d: S05's reported request rebuilt from handoff 4's part 8 (F34 to F43, with R04). Each offer shows its state as a badge and its total large; the reports and the decisions are ruled lists, and both decisions share one card. A removal's consequences are a list, and its layout stays the same when its preview runs out, with the words typed. A request changed meanwhile shows the reason typed; a removal in doubt, support's page, a request removed and one with nothing to decide follow their frames. The plan's section and table, nine inventory rows, this lane's state, audit row, PR table and progress. #271's merge recorded.

**Why:** The founder said to rebuild this lane's screens from handoff 4 (23:42 UTC on 2026-12-20); part 8's reported request comes after #271's records.

**Verified:** Studio typecheck, eslint, copy lint (0 findings), Vitest 1,176 of 1,176; the whole smoke suite, 474 of 474, on this same `apps/studio` and `packages` tree, in three parts side by side (`--shard`, each its own ports and temporary folder). Each frame compared with its shot at 1280 and 390 points when the part was built. A fresh subagent's review: one must-fix, three should-fix and six minor, all fixed. `pnpm run format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`. #271's last runs: `ci` (51001989438) green on `8f0934f`, on its second attempt (the api lane's `retention.test.ts` stopped its worker after a fixed 200 ms; fixed in its PR #274), `app` (50998730951) green on `e4a13c3`.

**Not verified:** `main`'s `ci` (51080828337), `deploy-dev` (51080828360) and `app` (51080828366) on #271, still running. This push's `ci`, `web` and `app`. On `dev`: a reported request's page needs the founder's signed-in check.

**Decisions and questions:** None. What stays different from a frame, and why, is in the plan's section and each inventory row.

**Next:** This push's runs, then this branch's PR and the founder's card.
