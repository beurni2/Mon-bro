#### 2026-12-17 02:25 UTC · app · app/st2-reservations · PR #178

**Did:** Two fixes from the shots of `6c6c5de` against handoff 3's frames: F40's old and new totals stack below 360 points at the text's size (`apps/mobile/src/screens/Reservation.tsx` `useTotalsStacked`, `TOTALS_SIDE_BY_SIDE`; testID `reserve-totals`), and the expired, cancelled and suspended branch's cards sit on the neutral panel's control edge (`ReservationPage`); `tests/screens.test.tsx` gains seven tests; the B22 / Prix modifié and Boutique suspendue inventory rows say so. Recorded the shots and `main`'s runs on `4992802`.

**Why:** At 320 points F40's old total broke before « CFA » beside the new one in the amount's size (`shots/B22-prix-modifie-320.png`), and F39, F41 and F43 draw these cards on the control edge where the build drew forest and critical (the frames' edge pixels, 113 133 119, against the shots').

**Verified:** In `apps/mobile`, `npx tsc --noEmit -p .`, `npx eslint .` and `CI=1 npx jest` pass (60 suites, 1 748 tests); with the threshold at 300 two of the four totals tests fail, and with the old edges all three edge tests fail. The `app` run of `6c6c5de` (49950974099) passed with all 936 shots of the 312 states. On `main` at `4992802`: `ci` 49950445726, `deploy-dev` 49950445809 (health 200, the Supabase probe 106 of 106) and `app` 49950445750 passed.

**Not verified:** This commit's shots (its `app` run); the four operations on `dev` from the app; TalkBack and VoiceOver on a phone.

**Decisions and questions:** 360 points is where the old total fits beside the new one in the amount's size with a margin (the card's inner width at 390 points is 326); B09's F33 keeps its own rule (`useStacked`), its totals smaller. No new FQ.

**Next:** This commit's `ci` and `app` run: `B22-prix-modifie-320` with the totals stacked, the three cards on the control edge; then the PR's Evidence section, `mergeable_state`, a trial merge with `main` and the founder's card.
