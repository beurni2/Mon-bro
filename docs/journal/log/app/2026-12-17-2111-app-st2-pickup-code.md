#### 2026-12-17 21:11 UTC · app · app/st2-pickup-code · PR none

**Did:** Recorded PR #188 (lists read again on return) squash-merged as `f86c161` at 20:32 UTC at the founder's approval of `2fc7014`, with `main`'s runs. Built slice 8a (`docs/plans/stage-2-app-pickup.md`, slice 8's plan in four parts): B23 · Mon retrait at `app/retrait/[id].tsx` (`src/requests/PickupFlow.tsx`, `src/screens/Pickup.tsx`, `src/requests/pickupWords.ts`; `src/api/reservations.ts` `pickupCodeQuery`, `reissuePickupCode`, `handedOverQuery`), F44 to F48 by the reservation's state as of now, « Voir mon retrait » from B22, Mes réservations and Accueil, 11 Lab states (339), the inventory's B23 rows, FQ92.

**Why:** Slice 8 of Stage 2's app plan: the buyer shows the pickup code at the counter only after checking the product and the amount (spec §14, handoff 3's D1), and the code is restricted data (T13) read only on B23 and never saved (FQ50).

**Verified:** On `main` at `f86c161`: `ci` 50151171390 and `deploy-dev` 50151171560 (20:55 UTC) passed; `app-preview` 50156490022 published it (`evidence` `main/f86c161/app/expo-go.md`). In `apps/mobile`: `npx tsc --noEmit -p .`, `npx eslint src app tests fixtures`, the copy lint, `CI=1 npx jest` (65 suites, 1 886 tests: `tests/pickup.test.tsx` 20, `tests/pickup-words.test.ts` 5, and the guards, keys, Lab and return-to-the-app tests). A fresh subagent's review: 2 must-fix and 8 should-fix, fixed or answered; three of the new tests each fail with their fix taken out.

**Not verified:** `main`'s `app` run on `f86c161` (50151171501), still shooting; this branch's shots against F44 to F48 (its `app` run); B23 on a phone against `dev` (the founder's try once merged); TalkBack and VoiceOver reading the code digit by digit.

**Decisions and questions:** FQ92 (reserved through the coordinator): whether B23 hides the code from the app switcher and screenshots; default, change nothing. Until B30 and B31, B23's dock holds « Voir ma réservation », so B22's cancellation stays one tap away; a held reservation's code isn't read, as F47 draws it, though the server would show it.

**Next:** `ci` on this commit, the PR, its number in a journal-only commit, its `app` run against F44 to F48, the founder's card.
