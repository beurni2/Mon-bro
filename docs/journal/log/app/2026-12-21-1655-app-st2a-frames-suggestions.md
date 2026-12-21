#### 2026-12-21 16:55 UTC · app · app/st2a-frames-suggestions · PR none

**Did:** Recorded PR #249 (the catalog product's head) squash-merged as `7c67b9b` at 16:14 UTC at the founder's approval of `beb3884` and the coordinator's go; `main`'s `ci` 50843406938, `deploy-dev` 50843406943 and `app` 50843407012 passed. Rebuilt B08's 8 suggestion states from handoff 4's part 4, F38 to F45 (`docs/plans/stage-2a-app-frames.md`, "8.4c: what changes"): dates beside the clock, the brand as a row with « Non précisée », « Détails » under a rule, the exchanges in one card, the offline notice above the title, F39's reason heading (`apps/mobile/src/screens/Suggest.tsx`); an answer with no answer back held with its send, kept in memory across leaving under `keys.suggestionAnswer` and settled by the next read at another version, too many tries counted down (`src/requests/SuggestFlow.tsx`); Recherches' chips above « Recherches publiées » (`src/screens/Searches.tsx`). The Lab's 11 states reference their frames; the inventory's 8 rows are `built`.

**Why:** Slice 8 rebuilds handoff 4's `received 4` states from their frames (T50); F40 asks that leaving keep the result of a send to check, and only « Réessayer » may send a try nobody knows the end of again (T54).

**Verified:** The whole app suite: 2 368 tests in 76 suites pass; TypeScript, ESLint, the copy lint and Prettier pass. Seven mutations of the new code each failed its tests. A fresh subagent's review: 1 must-fix, 5 should-fix, 8 nits, fixed but two nits answered in the PR.

**Not verified:** The emulator's shots (this commit's `app` run); TalkBack and VoiceOver on a phone; the answer on `dev` (it needs Studio to ask for information on a real suggestion).

**Decisions and questions:** The held answer stays in memory only, never on the phone (T14). New words for the founder (D6): « Non précisée »; the exchanges' titles without their time. « Réessayer » keeps the refresh icon (approved 20 December); F45's « Créer une recherche » kept.

**Next:** `ci` green, the PR, its number in a journal-only commit, the shots beside the frames, the founder's card.
