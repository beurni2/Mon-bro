#### 2026-12-24 21:53 UTC · app · app/st3-reserve-price · PR none

**Did:** Read the first push's 1,644 shots, and fixed the one fault they showed: on Android a held button kept its dashed edge once it could be pressed, on every page. The edge is said solid wherever a dashed one can go (`apps/mobile/src/ui/{Button,TextField,Card}.tsx`, `src/screens/{Voice,Thread}.tsx`; a new row in `docs/LIMITATIONS.md`). Recorded `main`'s runs for PR #350, and the shots in the plan.

**Why:** A buyer whose reservation wasn't confirmed saw « Réessayer » as if it couldn't be pressed (T49, T54).

**Verified:** The `app` run 51666469085 of `dcbbeb92b`: the 30 new shots read at 390, 320 and 200 %, 15 others differ from `fc1e126`'s, all as meant; what became of a press stands above the bar at each size. The cause, in React Native 0.88.1's source (`BorderDrawable.kt`). On this tree in the session: all 3,347 of the app's tests (`tests/edges.test.tsx` is new), the type check, ESLint, Prettier and the copy lint.

**Not verified:** The solid edge on an emulator: this push's `app` run shows it on `B22-non-confirmee`. `ci` 51666469104 failed twice on one test of the api lane, « is removed and kept again one after the other », whose expected order isn't promised; its correction is in PR #352.

**Decisions and questions:** None.

**Next:** `ci` and `app` green on this commit, the PR, a journal-only commit with its number, the founder's decision card.
