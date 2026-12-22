#### 2026-12-22 17:09 UTC · web · web/st2a-frames-storefront · PR none

**Did:** Slice 6.4e: W03, a shop's public page, rebuilt from handoff 4's part 8 (F44 to F49). Its photos stand one under the other, each whole with its caption; its reviews' summary, the missing photo's box and "Réessayer" follow their frames, and so do the header and footer that every public page shares. The plan's section and table, four inventory rows, this lane's state, audit row, PR table and progress. #275's merge recorded. The state's next step for the operator's name now says the API gives it (the api lane's #269).

**Why:** The founder said to rebuild this lane's screens from handoff 4 (23:42 UTC on 2026-12-20); this is part 8's last set of frames.

**Verified:** In `apps/site`, on `main`'s tree with this change: typecheck, eslint, copy lint (0 findings), Vitest 58 of 58, a fresh build and the whole smoke suite, 16 of 16. Each frame compared with its shot at 1280, 390 and 320 points and at 200 % text when the part was built. A fresh subagent's review: no must-fix, three should-fix and six minor, all fixed but one asked of the api lane. `pnpm run format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`. #275's last runs: `ci` (51087217639) green on `f934890`, `app` (51081398734) green on `28aa21f`. #271's: `deploy-dev` (51080828360) and `app` (51080828366) green on `ab5b9f4`.

**Not verified:** `main`'s `ci` (51118236350), `web` (51118236453), `deploy-dev` (51118236512) and `app` (51118236380) on #275, still running. This push's `ci`, `web` and `app`. A branch's real photos on `dev`.

**Decisions and questions:** Asked of the api lane: round a reviews' average down, so that only a perfect one reads 5 (24 fives and a four read "5 / 5" today). What stays different from a frame, and why, is in the plan's section and each inventory row.

**Next:** This push's runs, then this branch's PR and the founder's card.
