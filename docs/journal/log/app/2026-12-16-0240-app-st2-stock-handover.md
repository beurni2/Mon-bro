#### 2026-12-16 02:40 UTC · app · app/st2-stock-handover · PR none

**Did:** M11's history reads the api lane's new stock movement `handover` (a reservation handed to its buyer at the counter): `apps/mobile/src/api/shapes.ts` `MOVEMENT_REASONS` and `MovementBody` take it, `src/api/catalog.ts` `OwnMovement` reads it; `strings/pro.json` `stock.reason.handover` « Retrait d’un acheteur », its units signed as they leave the shelf, by the person who confirmed it. The Lab's `M11-historique` shows one below the count (`fixtures/lab.ts` `mvt_handover`). Tests in `tests/api-shapes.test.ts`, `tests/catalog.test.tsx` (with a planted buyer's name and pickup code neither shown nor kept), `tests/screens.test.tsx`. FQ34's default gains the word (`docs/QUESTIONS.md`); the M11 / Historique row and the plan say so. Also records PR #166's merge (`48f7141`) and the api lane's PR #167 (`e043d6d`).

**Why:** The api lane's relay of 02:30 UTC on 2026-12-16: its slice 6 part 1 (`api/st2-handover`, spec §14) adds `handover` to `StockMovementReason`, and M11's guard refused any reason it didn't list, so every line handed over would have read as unavailable. The api lane holds its merge until this one merges.

**Verified:** `CI=1 npx jest`: 53 suites, all passed; `npx tsc --noEmit -p .`, `npx eslint .`, the copy lint (0 findings). The guard's and the history's tests fail with `handover` taken out of `MOVEMENT_REASONS`. `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py` pass.

**Not verified:** The api lane's slice 6 part 1 itself (not merged); its movement is tested as its relay describes it. The `app` run's shots of this commit.

**Decisions and questions:** FQ34's default gains « Retrait d’un acheteur » (the review's point: « Remise » alone reads as a discount). Reviewed by a fresh subagent before this commit: no must-fix; two should-fix fixed (`MovementBody`'s reason widened with `handover` until the contract has it, `OwnMovement` reading it from there; the history's test plants a buyer's name and a pickup code that must be neither shown nor kept); the docs it asked for are in this commit; nits: a comment fixed, the Lab's low version numbers left as they were (loose before this change).

**Next:** `ci` and `app` on this commit; the PR, its number to the api lane, a journal-only commit; the founder's card; then PR #165's card.
