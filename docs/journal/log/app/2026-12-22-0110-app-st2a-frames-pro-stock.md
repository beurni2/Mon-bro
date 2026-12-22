#### 2026-12-22 01:10 UTC · app · app/st2a-frames-pro-stock · PR none

**Did:** Rebuilt M11's and M12's ten states from handoff 4's part 6, F29 to F38, with its references R02 and R03 (`docs/plans/stage-2a-app-frames.md`, "8.6d: what changes"): the stock's list, history, count and écart (`apps/mobile/src/screens/Stock.tsx`, `src/pro/StockFlow.tsx`, `src/pro/catalogWords.ts`), the branch's reservations (`src/screens/ShopReservations.tsx`, `src/pro/reservationWords.ts`), M05 / Aucune demande (`src/screens/Leads.tsx` `LeadsHead`, `src/screens/Pro.tsx`). Recorded PR #254's merge, PR #258's approval and `main`'s runs. The inventory's 10 rows are `built`.

**Why:** Slice 8 rebuilds handoff 4's `received 4` states from their frames (T50). The review found that a merged reference's page was lost once the phone was back online: its line, read again, is gone.

**Verified:** The whole app suite: 2 404 tests in 76 suites pass (one, on the branch named in M05's empty panel, changed for R03 and run again with its file); TypeScript, ESLint, the copy lint and Prettier pass. The three new tests on a merged reference fail without the fix. A fresh subagent's review: 1 must-fix, 3 should-fix and 7 minor, fixed or recorded; no leak found. 8.6b's shots (`4d69386`) read beside F09 to F22, matching.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack and VoiceOver, in particular where the focus lands when a merged reference redraws its page.

**Decisions and questions:** New words for the founder, in the PR (D6): « 2 unités réservées », « 2 unités libérées », « 2 unités remises », each with one unit too. A cancelled reservation keeps « Montant prévu » and its way to M12 / Libérée, which F35 leaves out.

**Next:** the shots beside F29 to F38, R02 and R03; part 8.6e (F39 to F55); `main` merged in and the PR once 8.5b to 8.6c are on `main`.
