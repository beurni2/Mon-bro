#### 2026-12-22 21:35 UTC · web · web/st2a-studio-typed-text · PR none

**Did:** Slice 6.6, two small faults of Studio's forms. A text typed over several lines now reaches the API as typed: a browser posts each line break as two characters, so a reason of 500 characters over two lines was refused as too long, and the API kept a character nobody typed. A vocabulary term's retirement whose reason the API refuses now says so at the reason's field, which takes the focus. The plan's section and table, one inventory row, this lane's state, audit row, PR table and progress. #282's merge recorded.

**Why:** The first fault was found while the earlier parts were built; the second is slice 5b's review's follow-up.

**Verified:** On this same `apps/studio` and `packages` tree: typecheck, eslint, copy lint (0 findings), Vitest 1,181 of 1,181, a fresh build and the whole smoke suite, 478 of 478, in three parts side by side (`--shard`, each its own ports and temporary folder). That run used the lockfile before PR #284, whose changed packages only the app uses (`pnpm why css-select`: `react-native-svg` in `@monbro/mobile`). The new tests fail without the change. A fresh subagent's review: no must-fix, one should-fix and five minor, all fixed or answered. `pnpm run format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`. #282's last runs: `ci` (51150548868) green on `46e60e1`, `app` (51145116739) green on `9e181ab`. #278's: `deploy-dev` (51144395619) and `app` (51144395637) green on `aceca17`.

**Not verified:** `main`'s `ci` (51175684201), `web` (51175684253), `deploy-dev` (51175684209) and `app` (51175684287) on #282, still running. This push's `ci`, `web` and `app`.

**Decisions and questions:** None.

**Next:** This push's runs, then this branch's PR and the founder's card.
