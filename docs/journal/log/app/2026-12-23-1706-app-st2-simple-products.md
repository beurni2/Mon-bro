#### 2026-12-23 17:06 UTC · app · app/st2-simple-products · PR none

**Did:** The simplification's part 7 (`docs/plans/simple-products.md`): « Mes produits » is a plain list with one filter past ten products (`apps/mobile/src/screens/Products.tsx`, `src/pro/ProductsFlow.tsx`); proposals say each thing once (`src/screens/Proposals.tsx`); stock is « En boutique », « Réservés », « Libres », what's to settle first (`src/screens/Stock.tsx`, `src/pro/StockFlow.tsx`, `src/pro/catalogWords.ts`). 1 new Lab state.

**Why:** The founder chose it last of seven (by card, 2026-12-23, 02:34 UTC): two filters over four products, and four stock numbers in accounting words.

**Verified:** The whole app suite passes (2,907 tests); TypeScript, ESLint, the copy lint and Prettier pass. One fresh subagent before the first commit: 1 must-fix, 5 should-fix, 7 small points, all fixed, each fix with its test.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** Notes under FQ30 and FQ34; KD22 in `design/reference/INVENTORY.md`; the three things given up are said in the PR, for the founder's approval. Records PR #310's merge (`1a6c6544f`, 17:05 UTC, the founder's card at 16:16 UTC) and `main`'s runs on #309 (`ci` 51364550161, `deploy-dev` 51364550099, `app` 51364550294), all passed.

**Next:** Read its shots, open its PR, the founder's card, the merge; then `app/st2-accepted-at` and `app/st2-request-news`, one try of both apps on `dev` for the founder, and handoff 6 cut to the simpler pages.
