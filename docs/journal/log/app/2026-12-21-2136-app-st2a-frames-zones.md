#### 2026-12-21 21:36 UTC · app · app/st2a-frames-zones · PR none

**Did:** Rebuilt B03 / Hors ligne and B29's Modifier mes zones, Zone archivée, Zones d'invité and Hors connexion from handoff 4's part 5, F23 to F27, and the variant V04 (`docs/plans/stage-2a-app-frames.md`, "8.5c: what changes"): the zones' search under its label, the city an outlined button, the failure's notice (`apps/mobile/src/screens/Places.tsx`, `Preferences.tsx`, `MyPreferences.tsx`). B03 offline now says so where it waited on « Chargement… » (`src/prefs/PreferencesFlow.tsx`), and a button held for a list that couldn't be read says what to do. A Lab state for V04, `B03-service-indisponible`. Recorded PR #254's merge (`ec62536`) and `main`'s runs. The inventory's 5 rows are `built`.

**Why:** Slice 8 rebuilds handoff 4's `received 4` states from their frames (T50). The offline wait was found by the review: a read paused by TanStack Query has no error, which B03's panel waited for (T52).

**Verified:** The whole app suite: 2 404 tests in 76 suites pass; TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review: 1 must-fix, 6 should-fix, 9 nits, fixed but three small ones said in the state. The api lane's `plist` change (PR #257, `c8c562c`) checked for the app: `expo config` and `expo prebuild` for Android and iOS write the same 57 files as `main`'s `ec62536`.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack, VoiceOver and a real keyboard on a phone; `ci`'s `audit` step, red on every branch until PR #257 is on `main`.

**Decisions and questions:** No new words. Step 2 follows F23, the later drawing of the same step, whether its zones are read or not; F11, F15, F59 and F60 stay its references.

**Next:** PR #257 on `main`, then `main` merged into `app/st2a-frames-receipt`, its PR and card; then this branch the same way, its shots read beside F23 to F27.
