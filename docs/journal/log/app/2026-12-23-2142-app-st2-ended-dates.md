#### 2026-12-23 21:42 UTC · app · app/st2-ended-dates · PR none

**Did:** B22 / Historique des réservations: each past reservation says when it ended (`docs/plans/simple-home.md`, "When each ended"; `apps/mobile/src/requests/reservationWords.ts` `reservationCardOf`, `src/api/reservations.ts` `ownReservation`, `src/api/shapes.ts` `isReservationSummary`), from the api lane's `ended_at`. The history reads the last ended first, as the server now gives it; those that lapse on screen join it in that order (`splitReservations`).

**Why:** F05 of handoff 4's part 5 draws the date on each; only an expired one had one, for want of data.

**Verified:** The whole app suite passes (2,936 tests); TypeScript, ESLint, the copy lint and Prettier pass. One fresh subagent before the first commit: no must-fix, 2 should-fix, 5 nits, all fixed or answered.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** Records PR #317's merge (`d1dc120c3`, 21:41 UTC, the founder's card at 21:04 UTC) and `main`'s runs on #314 (`ci` 51425494448, `deploy-dev` 51425494397, `app` 51425494297), all passed. One new row in `docs/LIMITATIONS.md`: an emulator's status bar 24 points shorter in one run.

**Next:** Read its shots, open its PR, the founder's card, the merge; then what the founder's try of both apps finds, and handoff 6 cut to the simpler pages.
