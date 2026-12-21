#### 2026-12-21 18:53 UTC · app · app/st2a-frames-pickup · PR none

**Did:** Recorded PR #252 (B08's suggestion states) squash-merged as `670d5bb` at 18:09 UTC at the founder's approval of `1a71ff3` and the coordinator's go; `main`'s `ci` 50865847541, `deploy-dev` 50865847268 and `app` 50865847360 passed. Rebuilt B22's and B23's 10 states from handoff 4's part 5, F01 to F10 (`docs/plans/stage-2a-app-frames.md`, "8.5a: what changes"): the head's semibold line, the week's second line, outlined and text buttons where links were, the question on the neutral edge, notices in part 3's look (`apps/mobile/src/screens/Reservation.tsx`, `src/screens/MyReservations.tsx`); B23's ready state as F07, the check said done once the code shows, the code in its own area (`src/screens/Pickup.tsx`); a replacement with no answer back keeps the code hidden and unread until « Réessayer » settles it under its key, a refusal to it reads the code there again (`src/requests/PickupFlow.tsx`); too many tries at reserving say the wait alone (`src/requests/ReserveFlow.tsx`). The Lab's 11 states reference their frames; the inventory's 10 rows are `built`.

**Why:** Slice 8 rebuilds handoff 4's `received 4` states from their frames (T50); F08 draws the code masked until the replacement is settled, since a read alone can't say whether the old code still works (T13, T54).

**Verified:** The whole app suite: 2 385 tests in 76 suites pass; TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review: 1 must-fix, 6 should-fix, 4 nits, fixed but the code's size at 320 points and 200 %, left to this commit's shots.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack and VoiceOver on a phone; the replacement on `dev`.

**Decisions and questions:** B23's ready state follows part 5's F07, the later drawing of F44's screen (a difference on B23 / Prêt à retirer's row). Once the code shows its box goes (F07's note), so a shown code can't be unticked. A refusal or a limit to « Réessayer » reads the code there again, on the api lane's promise that a committed key replays, never limited. No new words.

**Next:** `ci` green, the PR, its number in a journal-only commit, the shots beside the frames, the founder's card.
