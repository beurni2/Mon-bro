#### 2026-12-23 18:26 UTC · app · app/st2-accepted-at · PR none

**Did:** M06 / Révision acceptée and Offre réservée say when the buyer accepted (« Acceptée le … », « Réservée le … ») and, in « Historique », the total the version replaced where it differs (`docs/plans/stage-2-app-offers.md`, 6f; `apps/mobile/src/pro/offerWords.ts` `statusOf`, `replacedTotalOf`; `src/api/leads.ts`, `src/api/shapes.ts`, `src/screens/Offers.tsx`).

**Why:** F24 draws both; the branch's offer carries them since the api lane's PR #291 (`accepted_at`, `previous`).

**Verified:** The whole app suite passes (2,908 tests); TypeScript, ESLint, the copy lint and Prettier pass. One fresh subagent before the first commit: no must-fix, 2 should-fix, 2 nits, all fixed.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** F24's « Comparer avec la version précédente » isn't built (ADR-067). Records PR #311's merge (`7697791c7`, 18:25 UTC, the founder's card at 18:25 UTC) and `main`'s runs on #310 (`ci` 51389706991, `deploy-dev` 51389707049, `app` 51389707279), all passed.

**Next:** Read its shots, open its PR, the founder's card, the merge; then `app/st2-request-news`, from `main` once this is on it.
