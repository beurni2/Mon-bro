#### 2026-12-17 19:20 UTC · app · app/st2-foreground-refetch · PR none

**Did:** Recorded PR #185 (slice 7c) squash-merged as `38492ea` at 18:29 UTC at the founder's approval of `1b1c1ed`, with `main`'s runs, and the api lane's PR #187 after it. Wired React Native's `AppState` to TanStack Query's `focusManager` (`apps/mobile/src/api/focus.ts` `watchFocus`, started in `src/api/DataProvider.tsx`): back in front, every query the app holds whose copy is older than its stale time is read again; away, nothing is read again and a thread's polling pauses. `tests/foreground.test.tsx` (6); the plan `docs/plans/stage-2-app-foreground.md`.

**Why:** Slice 7b's review: React Native has no window focus, so a list left open (Mes réservations, Accueil's pickup, Ventes, a request's offers) showed its old copy online until the screen was left or the network came back. One fix for every query (T52).

**Verified:** On `main` at `38492ea`: `ci` 50126577141, `deploy-dev` 50126575819 (18:52 UTC) and `app` 50126575698 (19:14 UTC) passed; `app-preview` 50130880625 published it (`evidence` `main/38492ea/app/expo-go.md`); the PR's last `app` run, 50018416915 on `1b1c1ed`, passed with 984 shots. On `38851f6` (PR #187), `ci`, `web` and `deploy-dev` passed. In `apps/mobile`: `npx tsc --noEmit -p .`, `npx eslint .`, `CI=1 npx jest` (63 suites, 1 836 tests); taking out `watchFocus()` fails four of the six new tests, counting « inactive » as in front one, the first reading one. A fresh subagent's review: no must-fix, its 3 should-fix fixed.

**Not verified:** On a phone: the return from another app in Expo Go (the founder's try, steps with the PR); `main`'s `app` run on `38851f6`, still shooting.

**Decisions and questions:** iOS's « inactive » counts as away, as TanStack's React Native guide does; B07's and B05's counted reads take a turn at their limits at each return while held (the plan says why that's kept).

**Next:** `ci` on this commit, the PR, its number in a journal-only commit, its `app` run, the founder's card.
