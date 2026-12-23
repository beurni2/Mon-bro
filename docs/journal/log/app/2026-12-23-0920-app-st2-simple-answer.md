#### 2026-12-23 09:20 UTC · app · app/st2-simple-answer · PR none

**Did:** The simplification's part 2 (`docs/plans/simple-answer.md`): « Demandes » is one card per request (`apps/mobile/src/screens/Leads.tsx`, `src/pro/leadWords.ts` `leadCardOf`); its page is the request and the offer's form together (`src/pro/LeadsFlow.tsx` `LeadPage`, `src/screens/Offers.tsx`), then « Vérifiez votre offre »; the AI help opens on « Décrire mon offre avec mes mots » alone. 2 new Lab states and inventory rows. « Next, in order » (`docs/journal/app.md`) keeps what is still to do.

**Why:** The founder chose it second of seven (by card, 2026-12-23, 02:34 UTC): answering took up to four pages that repeated the same product, shop and quantity.

**Verified:** The whole app suite passes (2,871 tests); TypeScript, ESLint, the copy lint and Prettier pass. One fresh subagent before the first commit: 2 must-fix, 7 should-fix, 6 nits, all fixed but one answered in the plan, each fix with its test.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** ADR-067 (merged with PR #292). New words in the plan and the PR (D6).

**Next:** Read its shots, open its PR, the approval, the merge; then part 3 (`app/st2-simple-labels`), from `main` once this is on it.
