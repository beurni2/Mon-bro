#### 2026-12-23 20:01 UTC · app · app/st2-request-news · PR none

**Did:** B08 / Nouvelle offre (`docs/plans/stage-2-app-request-news.md`): each request's card in « Recherches » says its new offers, changed offers and new messages, with the shop when one sent them all (`apps/mobile/src/screens/Searches.tsx`, `src/requests/newsWords.ts`, `src/api/news.ts`); « Offres reçues », an offer's page and a conversation name what they draw to the server (`src/requests/seen.ts` `useSeen`, `markIntentSeen`), so it stops being new. 2 new Lab states.

**Why:** Spec §3 and ux B08 ask for it, and F21 draws it; the server's side is the api lane's PR #308 (ADR-068).

**Verified:** The whole app suite passes (2,936 tests); TypeScript, ESLint, the copy lint and Prettier pass. One fresh subagent before the first commit: 2 must-fix, 3 should-fix, 4 nits, all fixed but one the server ignores, each fix with its test. Eighteen rules broken one at a time: a test fails for each.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** KD23 in `design/reference/INVENTORY.md`: the card has no button. Records PR #314's merge (`5876b580b`, 20:00 UTC, the founder's card at 19:20 UTC) and `main`'s runs on #311 (`ci` 51406340831, `deploy-dev` 51406340522, `app` 51406340642), all passed.

**Next:** Read its shots, open its PR, the founder's card, the merge; then the founder's one try of both apps on `dev`, and handoff 6 cut to the simpler pages.
