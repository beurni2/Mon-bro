#### 2026-12-25 10:02 UTC · app · app/st4-shop-disputes · PR none

**Did:** Stage 4's app slice 6a (`docs/plans/stage-4-app-shop-disputes.md`): a shop answers a dispute (M19 / Assistance, Preuves, Décision). « 1 question de Mon Bro » on Accueil, « Assistance » in Boutique, « Voir le dossier » under a blocked sale; why its money is held, Mon Bro's question and its time, an answer in words, a photo or both, a precision, and what was decided. `apps/mobile/src/api/shopCases.ts`, guards in `src/api/shapes.ts`, `src/api/cache.ts` (`NEEDS`), `src/pro/caseWords.ts`, `src/pro/CasesFlow.tsx`, `src/screens/ShopCases.tsx`, `app/pro/boutique/assistance/`, `app/pro/ventes/dossier.tsx`; 26 new Lab states and their inventory rows. The journal records PR #383's merge and `main`'s runs on it. On « Compte de versement », « 72 heures » no longer breaks after the number (seen on PR #383's shots).

**Why:** the founder started Stage 4 (03:46 UTC); ux §15, §26; spec §17, §18; T1, T6, T7, T9, T14, T20, T34, T42, T47 to T54; FQ71; handoff 7's F11 and F12.

**Verified:** On the new `main`, the 287 tests of the files it touches, `tsc`, ESLint, Prettier and the copy lint pass. 47 deliberate faults: 45 are caught by a test, the other two are second guards of a rule that a first one keeps. One fresh subagent, privacy and money included: 2 must-fix (a question on a decided case that nobody could answer; a server without the list emptied the branch's other copies), 5 should-fix, 6 small, all fixed or answered (the plan's "After the independent review").

**Not verified:** its screenshots, until the `app` run; `dev`, which answers none of its calls until the api lane's disputes; TalkBack and VoiceOver on a phone.

**Decisions and questions:** no new question; FQ71 and FQ128 stand on their defaults. F12's title « Le client sera remboursé » reads « L'argent sera rendu au client », because « remboursé » is kept for a refund the partner confirmed (T34, T37). Words no source gives are in the plan and the pull request.

**Next:** `ci`, the shots beside F11 and F12, the pull request, its approval and its merge; then `app/st4-shop-cases`.
