#### 2026-12-25 02:39 UTC · web · web/st3-guidance-switch · PR none

**Did:** `ai_price_guidance` joins `AI_FEATURES` (`apps/studio/src/switches.ts`; the type `Coming` goes): « Guidage du Prix du Jour » is a row of Réglages → Fonctions, switched like the others. What each guidance's switch stops is said by what people lose. A refused send while an earlier one had no answer is titled « Cet envoi n’a pas abouti » in every form (`review.notTakenTitle`), over the earlier send's line, said once; a field refused before sending says « Corrigez les champs signalés. » without « rien n’a été enregistré » (`common.fixFields`); a draft checked again keeps its publication's doubt (`catalogue/produits/[id]/steps.ts`).

**Why:** `docs/plans/stage-3-web-price-guidance.md`, section 2: the api lane's PR #360 is live on `dev`, and its evaluation needs the switch. The titles said « non enregistrée » over a line saying the earlier send may have been recorded, in 26 of 37 forms (T54).

**Verified:** `tsc`, `eslint`, the unit tests (1,274), the copy lint, `format:check`; Studio's whole browser suite, 751 passed (267, 245 and 239, three runs side by side). On the pages as they were, the new check fails for 26 of the 37 forms. Two fresh reviews: of the whole (1 must-fix, 4 should-fix, 6 nits) and of its fixes (2, 6 and 3), all fixed. PR #358 is on `main` (`41adf2ede`). Its `ci` (51708765069) and `deploy-dev` (51708765070) are green on `main`, live on `dev` at 02:37 UTC on 2026-12-25.

**Not verified:** Fonctions signed in on `dev`: this session can't sign in, and the switch stays off until the founder turns it on.

**Decisions and questions:** None.

**Next:** `ci` and `web` green, the PR, the founder's approval, the coordinator's go; then the api lane told.
