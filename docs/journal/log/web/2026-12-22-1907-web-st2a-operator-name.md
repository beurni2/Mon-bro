#### 2026-12-22 19:07 UTC · web · web/st2a-operator-name · PR none

**Did:** Slice 6.5: the signed-in operator's own name in Studio, from the field the api lane's PR #269 added to `getStudioOverview`. It stands at the rail's foot (at the page's foot below 960 points) and, with the role, over each button that records a decision, as handoff 4's frames draw it. On the pages whose frames don't draw the card "Accès à la décision", that line takes its place. The plan's section and table, the inventory rows it touches, this lane's state, audit row, PR table and progress. #278's merge recorded.

**Why:** Handoff 4's frames name the operator over each decision, and the founder said to rebuild from them (23:42 UTC on 2026-12-20); the earlier parts said the role alone until the API gave the name.

**Verified:** On this same `apps/studio` and `packages` tree: typecheck, eslint, copy lint (0 findings), Vitest 1,177 of 1,177, a fresh build and the whole smoke suite, 477 of 477, in three parts side by side (`--shard`, each its own ports and temporary folder). The shots compared with the frames when the part was built. A fresh subagent's review: three must-fix, three should-fix and three minor, all fixed or answered. `pnpm run format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`. #278's last runs: `ci` (51124979359) green on `ebc66cc`, `app` (51119336315) green on `0cb1bb3`. #275's `app` (51118236380) green on `7d195d3`.

**Not verified:** `main`'s `ci` (51144395496), `web` (51144395572), `deploy-dev` (51144395619) and `app` (51144395637) on #278, still running. This push's `ci`, `web` and `app`. On `dev`: the founder's own name, once merged, needs their signed-in look.

**Decisions and questions:** None. The api lane agreed (17:35 UTC on 2026-12-22) that a reviews' average below 5 never reads more than 4,9, in a PR of its own; nothing changes on the site.

**Next:** This push's runs, then this branch's PR and the founder's card.
