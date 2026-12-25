#### 2026-12-25 11:39 UTC · app · app/st4-shop-cases · PR none

**Did:** Stage 4's app slice 6b (`docs/plans/stage-4-app-shop-cases.md`): a shop contests a decision, once, and opens a case (M19 / Recours, Nouveau dossier). « Contester cette décision » under a decision against the shop; « Contacter l'assistance » under a blocked sale and for a restricted shop. One case at a time: when one is open already, the page leads there with the words, which are never sent as the answer to Mon Bro's question. `apps/mobile/src/pro/writing.ts` (what the three fields share), `src/pro/casesRead.ts`, `src/pro/CasesFlow.tsx`, `src/pro/caseWords.ts`, `src/api/shopCases.ts`, `src/screens/ShopCases.tsx`, `src/screens/Money.tsx`; routes `app/pro/ventes/nouveau-dossier.tsx`, `app/pro/boutique/assistance/nouveau.tsx`; 13 new Lab states and their inventory rows. The journal records PR #385's merge and `main`'s runs on it.

**Why:** the founder started Stage 4 (03:46 UTC); ux §15, §26; spec §17, §18; T6, T7, T9, T14, T20, T42, T47 to T54; FQ71, FQ128; F12 of handoff 7 draws « Contester cette décision ».

**Verified:** 361 tests of its seven files in the session, with types, lint, format and the copy lint; its bold lines keep their last word at 200 % text (`tests/last-word.test.tsx`). 60 deliberate faults: 49 caught at once, nine have a test since, two showed lines that did nothing, now gone. One fresh subagent, privacy included: 1 must-fix (a case found open pulled the person out of another tab), 5 should-fix, 5 small, all fixed (the plan's "After the independent review").

**Not verified:** its screenshots, until the `app` run; `dev`, which answers none of its calls until the api lane's disputes; TalkBack and VoiceOver on a phone.

**Decisions and questions:** no new question; FQ71 and FQ128 stand on their defaults. Agreed with the api lane: a blocked sale names its case only until it's resolved, or while its appeal waits. Words no source gives are in the plan and the pull request.

**Next:** `ci`, the shots beside F12, the pull request, its approval and its merge; then Gate B's evidence for the app.
