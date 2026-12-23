#### 2026-12-23 12:01 UTC · app · app/st2-simple-labels · PR none

**Did:** The simplification's part 3 (`docs/plans/simple-labels.md`): The role goes in Espace Pro's top bar and the « Rôle · … » pill goes (`apps/mobile/src/screens/Pro.tsx`); the branch above a button in three places alone (M11's « Enregistrer », M17's two); one budget block; « Pas de photo »; request references in support alone. Every Lab state is held to it (`tests/screens.test.tsx`).

**Why:** The founder chose it third of seven (by card, 2026-12-23, 02:34 UTC): each page of Espace Pro said the role and the shop up to four times.

**Verified:** The whole app suite passes (2873 tests); TypeScript, ESLint, the copy lint and Prettier pass. The suite ran before PR #303 reached `main`, whose contract change is Studio's alone; on this tree, TypeScript, `tests/api-shapes.test.ts`, `tests/lead-words.test.ts` and `tests/screens.test.tsx` pass. One fresh subagent before the first commit: no must-fix, 5 should-fix, 8 small points, all fixed or answered in the plan, each fix with its test.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** FQ48's note: a shop no longer reads a request's reference. KD18 in `design/reference/INVENTORY.md`.

**Next:** Read its shots, open its PR, the approval, the merge; then part 4 (`app/st2-simple-compare`), from `main` once this is on it.
