#### 2026-12-23 06:20 UTC · app · app/st2-report-request · PR none

**Did:** M05, « Signaler cette demande » (`docs/plans/stage-2-app-pro-demandes.md`, « Reporting a request »): `reportIntent` in `apps/mobile/src/api/leads.ts`; the report's panel moved from `src/screens/Thread.tsx` to `src/screens/Report.tsx`; `src/requests/reportFlow.ts` for both kinds of report; `src/pro/reporting.ts`, what stops a shop's report, M06's too; `src/screens/Leads.tsx` `LeadReport`. 6 Lab states, 4 new inventory rows. The PR before's merge and `main`'s runs on it recorded.

**Why:** A shop couldn't say that a request breaks the rules (spec §19) or isn't for it (cat §13.3); the server takes both since the api lane's PRs #190 and #260.

**Verified:** The whole app suite passes (2,839 tests); TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review, the server's code included: no must-fix, 2 should-fix, 6 nits, all fixed; the test for Android's Back on another tab fails without its fix.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, a report on `dev`.

**Decisions and questions:** « Ne concerne pas notre boutique » comes first, takes no comment, and its thanks promise no review (FQ102). New words (D6): the plan's list, for the next handoff.

**Next:** Read its shots, open its PR; then the waits after too many tries (`app/st2-waits`), from `main` once this is on it.
