#### 2026-12-22 23:18 UTC · web · web/st2a-studio-signin · PR none

**Did:** Slice 6.7: Studio's sign-in (S01) rebuilt from handoff 2's frames F21 to F25, F51 and F52: the number, the SMS code, the enrolment with its QR code beside the key, the account locked, no access, and the panel as a cream bar on a narrow screen. A number typed or pasted with +226 or 00226 is accepted; it was refused before. A refused resend counts down the wait the service gave. The plan's section and table, the inventory's last five `received 2` rows, this lane's state, audit row, PR table and progress. #286's merge recorded, and the api lane's answer on a reviews' average (its PR #283: only a perfect average reads 5).

**Why:** Handoff 2 drew these five states on 2026-12-08 and Studio still had Stage 0's; found when slice 6's plan was checked against the inventory.

**Verified:** On this same `apps/studio` tree: typecheck, eslint, copy lint (0 findings), Vitest 1,183 of 1,183, a fresh build and the whole smoke suite, 482 of 482, in three parts side by side (`--shard`, each its own ports and temporary folder). Since that run `packages` changed only one description's words (PR #283), and the lockfile only packages that the app alone uses (PR #284). Each frame compared with its shot at 1280, 390 and 320 points and at 200 % text when the part was built. A fresh subagent's review: no must-fix, nothing on security or privacy, four should-fix and eight minor, all fixed or answered. `pnpm run format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`. #286's last runs: `ci` (51182745504) green on `ed0e199`, `app` (51176184358) green on `50309d4`. #282's `app` (51175684287) green on `e9c9b06`.

**Not verified:** `main`'s `ci` (51195949862), `web` (51195949876), `deploy-dev` (51195950018) and `app` (51195949937) on #286, still running. This push's `ci`, `web` and `app`. On `dev`: the founder's next sign-in.

**Decisions and questions:** None.

**Next:** This push's runs, then this branch's PR and the founder's card.
