#### 2026-12-25 01:55 UTC · app · app/st3-favourites-savings · PR none

**Did:** Built slice 9 of Stage 3's plan: « Favoris » (B26) and « Mes économies » (B27) in Moi, with the heart on a pack's page (B11) and a shop's (B31) (`apps/mobile/src/saved/`, `src/api/saved.ts`, `src/screens/{Saved,Heart}.tsx`; `docs/plans/stage-3-favourites-savings.md`). Eleven new Lab states; the inventory's rows. Also a fault of Stage 2A's: another page opened while the microphone was starting (B05, M07) no longer leaves it to record under that page (`src/requests/dictation.ts`; two tests in `tests/voice.test.tsx`, each failing without the fix). Recorded PR #359's merge; `main`'s runs after it are still going.

**Why:** A buyer finds again what they liked, and sees what comparing saved them, only where a price proves it (ux §15; spec §18, §20; A13).

**Verified:** On this tree in the session: 3,547 of the app's tests, the type check, ESLint, Prettier and the copy lint. Two fresh subagents before the branch was opened: 2 must-fix, 10 should-fix, the rest small, all fixed. On `dev`: on 25 December, `GET` and `POST /v1/me/favourites`, `DELETE /v1/me/favourites/{favourite_id}` and `GET /v1/me/savings` answered 401 without an account (served).

**Not verified:** On an emulator: the `app` run of this push shoots the eleven states. The flow on a phone, on `dev`.

**Decisions and questions:** None new; the plan's "Decided here" lists the choices.

**Next:** `ci` green on this commit, the `app` shots read beside F03, F11 and F12 of handoff 6, the PR, its merge.
