#### 2026-12-21 22:05 UTC · web · web/st2a-frames-editor · PR #256

**Did:** Merged `main` at `628624f` into the branch, with no conflict: the api lane's PR #255 (S13's AI usage) and PR #257 (`pnpm-lock.yaml` to `plist` 5.2.2), and the app lane's PR #254 (B22, B23). This lane's own part is its journal: the state, the next steps and what waits.

**Why:** `ci` (50895063101) on `47fb35d` failed at the `audit` step alone, on GHSA-rwwr-mcmf-whxp, published that evening for `plist` 3.1.1 (the app's Expo tooling). `main` failed on it too at `ec62536` (`ci` 50896412368). PR #257 fixes it, and the coordinator asked at 22:02 UTC for `main` to be merged in.

**Verified:** On the merged tree: `pnpm install --frozen-lockfile`; `python3 tools/ci/ci_steps.py audit` passes (no high or critical advisory in a production dependency); every workspace's typecheck; Studio's Vitest 1,164; `format:check`; `log_numbers.py`; `inventory_counts.py` (web 126 `built`). `app` (50891450379) green on `668da61`. No file under `apps/studio` or `apps/site` comes from `main`, and its contract change since `defebed` is two descriptions.

**Not verified:** The smoke suite on the merged tree, which the push's `ci` runs. `deploy-dev` (50896412329) failed on `main` at `ec62536`; its cause wasn't read here (`main` at `628624f` is deploying).

**Decisions and questions:** None.

**Next:** This commit's `ci`, `web` and `app` green; `mergeable_state` clean and the trial merge; then the founder's card at this head.
