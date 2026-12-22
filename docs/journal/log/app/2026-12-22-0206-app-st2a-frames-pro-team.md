#### 2026-12-22 02:06 UTC · app · app/st2a-frames-pro-team · PR none

**Did:** Rebuilt M17's, M20's and M21's seventeen states from handoff 4's part 6, F39 to F55 and its reference R07 (`docs/plans/stage-2a-app-frames.md`, "8.6e: what changes"): the counter (`apps/mobile/src/screens/Counter.tsx`, `src/pro/CounterFlow.tsx`, `src/pro/counterWords.ts`), the storefront (`src/screens/Storefront.tsx`, `src/pro/StorefrontFlow.tsx`), the team (`src/screens/Staff.tsx`, `src/pro/StaffFlow.tsx`), a card that is one way on (`src/ui/Card.tsx` `WayCard`). Recorded PR #254's and PR #258's merges and `main`'s runs. The inventory's 17 rows are `built`: part 6 is whole.

**Why:** Slice 8 rebuilds handoff 4's `received 4` states from their frames (T50). F43 counts the wait down, where the app let another code go at once and the server refused it again; F47 shows a fiche whose typing stands, where Back lost it.

**Verified:** The whole app suite: 2 412 tests in 76 suites pass; TypeScript, ESLint, the copy lint and Prettier pass. The new tests on a lost answer and on an answer landing after the person went back each fail without their fix. A fresh subagent's review: no must-fix, 5 should-fix and nits, fixed or recorded; no leak found. 8.6c's shots (`3d6959d`) read beside F23 to F28 and R04 to R06, and 8.6d's (`8636a7e`) beside F29 to F38, R02 and R03: matching.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack and VoiceOver, in particular the notice said once and the cards' own buttons; the wait after too many codes on `dev`.

**Decisions and questions:** New words for the founder, in the PR (D6): « Vous », « Voir les droits de … », « Voir cette invitation », « Ouvrir l'invitation », « Réservation » as a receipt row's label. F49's note « brouillon conservé » isn't built: a further branch's form is sent once, and nothing of it is kept if it's left.

**Next:** the shots beside F39 to F55 and R07; 8.5c's PR once its `ci` is green, then 8.6a's to this branch's, one after the other.
