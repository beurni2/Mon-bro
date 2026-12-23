#### 2026-12-23 15:11 UTC · app · app/st2-simple-home · PR none

**Did:** The simplification's part 6 (`docs/plans/simple-home.md`): Accueil is the greeting, the zones, the pickup due, « Trouve-moi ça » and « Bientôt » (`apps/mobile/src/screens/Home.tsx`, the new route `/mes-zones`); Espace Pro's is « À faire maintenant » (`src/screens/ProHome.tsx`, `src/pro/homeWords.ts` `todosOf`); « Mes réservations » says « À retirer » once (`src/screens/MyReservations.tsx`).

**Why:** The founder chose it sixth of seven (by card, 2026-12-23, 02:34 UTC): Accueil offered each way to shop twice and three empty sections; M04 four titles for one list.

**Verified:** The whole app suite passes (2,893 tests); TypeScript, ESLint, the copy lint and Prettier pass. One fresh subagent before the first commit: 1 must-fix, 6 should-fix, 9 small points, all fixed, each fix with its test.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** KD21 in `design/reference/INVENTORY.md`; the search field's end and « Bientôt » are said in the PR, for the founder's approval. FQ104 stays open. Records PR #309's merge and `main`'s runs on #307 (`ci` 51353454245, `deploy-dev` 51353454141, `app` 51353454059), all passed.

**Next:** Read its shots, open its PR, the founder's card, the merge; then part 7 (`app/st2-simple-products`), from `main` once this is on it.
