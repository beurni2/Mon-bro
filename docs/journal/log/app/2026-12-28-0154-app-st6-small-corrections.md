#### 2026-12-28 01:54 UTC · app · app/st6-small-corrections · PR none

**Did:** Two small corrections (`docs/plans/stage-6-app-small-corrections.md`). In Espace Pro, « Vos saisies sont conservées sur cet écran. » is said only where something was typed: `src/pro/ProductsFlow.tsx` (`stopOf`), `src/pro/PlanEditorFlow.tsx`, `src/pro/ShopPlanFlow.tsx`, `src/pro/StaffFlow.tsx`, `src/pro/OffersFlow.tsx`. Android's Back is answered by the page in view alone: `src/nav/back.ts` (`useAndroidBack`) replaces the twelve listeners written by hand in `src/requests/`, `src/prefs/` and `app/connexion/index.tsx`. The last PR's merge and `main`'s runs after it recorded.

**Why:** A list that couldn't be read promised to keep what nobody had typed; and a question left open on a page answered Back in place of the page opened over it. Spec §22; ux §01; T52, T54; the founder's standing rule of 2026-12-23: very simple, each thing said once.

**Verified:** Types, ESLint, Prettier and the copy lint clean; the whole suite passes (5379 tests). The test of Back fails on the code from before. One fresh review compared the twelve listeners with that code; its five points are corrected or answered (the plan's Review).

**Not verified:** Back on a real Android phone. The pictures are to come; none should change.

**Decisions and questions:** None.

**Next:** `ci`, the PR, its pictures compared, the approval and the coordinator's slot. Then slice 12 of `docs/plans/stage-6-app.md` section 4.
