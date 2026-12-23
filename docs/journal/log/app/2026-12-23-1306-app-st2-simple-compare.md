#### 2026-12-23 13:06 UTC · app · app/st2-simple-compare · PR none

**Did:** The simplification's part 4 (`docs/plans/simple-compare.md`): Each offer in B09 is one card and one touch (`apps/mobile/src/screens/Compare.tsx`, `src/requests/matchWords.ts`); the offer's page says what happened first, then each thing once; the order from three offers. 2 new Lab states in place of 1.

**Why:** The founder chose it fourth of seven (by card, 2026-12-23, 02:34 UTC): one offer filled a screen, so two couldn't be compared.

**Verified:** The whole app suite passes (2,885 tests); TypeScript, ESLint, the copy lint and Prettier pass. The suite ran on the same app code before PRs #303 and #304, Studio's, reached `main`; on this tree, TypeScript and the five suites this part touches (`compare`, `match-words`, `api-shapes`, `lab`, `screens`: 1,400 tests) pass. One fresh subagent before the first commit: 1 must-fix, 6 should-fix and small points, all fixed or answered in the plan, each fix with its test.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** KD19 in `design/reference/INVENTORY.md`; what the comparison leaves out is said in the PR, for its approval. Records PR #306's merge and `main`'s runs on #302, all passed.

**Next:** Read its shots, open its PR, the approval, the merge; then part 5 (`app/st2-simple-reservation`), from `main` once this is on it.
