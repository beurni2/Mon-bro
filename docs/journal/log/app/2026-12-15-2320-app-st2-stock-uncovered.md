#### 2026-12-15 23:20 UTC · app · app/st2-stock-uncovered · PR none

**Did:** M11 reads the api lane's units missing for reservations before its slice 5 part 2 merges: `apps/mobile/src/api/shapes.ts` `isCounts` takes `uncovered` with on hand + uncovered = free + reserved + pooled and free stock 0 meanwhile, `isStockMovement` takes `uncovered_delta`; `src/api/catalog.ts` keeps `uncovered` only above zero, never `uncovered_delta`; `src/screens/Stock.tsx` shows « Manquant pour les réservations » among the counts (F36 to F38, F22's stock card) and « · Manquant · 2 » on the stock list, and F38's « Vérification nécessaire » on F37 while units are missing, on F36 for a count below what's reserved, on F38 once typed only past free stock; a discrepancy's STOCK_CONFLICT reads « Cet écart peut retirer au plus … ». Two Lab states, the inventory's rows, FQ34's words, the plan's section. Recorded PR #163's merge and `main`'s runs on `79846d7`, PR #165 open, and the api lane's PR #164 on `dev`.

**Why:** The api lane's relay of 22:52 and 22:53 UTC on 2026-12-15: its part 2 (spec §9, physical exceptions) records a count or a discrepancy past free stock and leaves the rest of the reservations uncovered; M11's guard refused any counts where on hand isn't free + reserved + pooled, so the stock list and history would have failed. The api lane merges its part 2 only after this.

**Verified:** `CI=1 npx jest` in `apps/mobile` (53 suites, 1 521 tests), `npx tsc --noEmit -p .`, `npx eslint .`, the copy lint; a fresh subagent's review (no must-fix, 4 should-fix and 8 nits, fixed or answered in the plan); each review fix undone once fails a test (the free-stock check, the history's warning, F38's condition, the count's warning). `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`, `pnpm run format:check` passed.

**Not verified:** This commit's `ci` and `app` runs and the two states' shots; the api lane's part 2 on `dev` (not built yet): its answers are as its relay says, tested here as the fake API replays them.

**Decisions and questions:** FQ34's default gains « Manquant pour les réservations », « Manquant · 2 » and « Cet écart peut retirer au plus … » (no spec or frame names them); F38's warning follows spec §9 (only a shortfall past free stock pauses the line), not the frame's every case. A release that frees fewer units than it releases keeps its words, for the next handoff.

**Next:** `ci` and the shots, the PR, its number to the api lane, the founder's card.
