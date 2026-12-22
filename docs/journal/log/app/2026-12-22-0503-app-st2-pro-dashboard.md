#### 2026-12-22 05:03 UTC · app · app/st2-pro-dashboard · PR none

**Did:** Stage 2's slice 8, part 8d (`docs/plans/stage-2-app-dashboard.md`): Espace Pro's Accueil, M04, from handoff 0's F19, handoff 2's F12 and handoff 3's F01. `apps/mobile/src/api/dashboard.ts` (`getBranchDashboard`), `src/pro/homeWords.ts`, `src/pro/HomeFlow.tsx`, `src/screens/ProHome.tsx`, `src/pro/fresh.ts`; Ventes' filter in its address; F30's product line on Ventes and M17; Offres refused without `answer_requests`. 11 Lab states, 9 new inventory rows, 4 updated; FQ104. Recorded PR #264's merge.

**Why:** A shop opens Espace Pro to know what waits: the pickups first, what to check, then the requests (ux §16, KD11). Each person sees only what they can act on (T20).

**Verified:** The whole app suite passes (2,493 tests, 78 suites); TypeScript, ESLint, the copy lint and Prettier pass. A fresh subagent's review, privacy included: 1 must-fix (a line could open a list kept from an earlier visit), 5 should-fix and 5 nits, all fixed but one, answered in the plan; four of the fixes checked by putting the fault back and seeing the test fail.

**Not verified:** The Android screenshots (the `app` run of this push), TalkBack, VoiceOver, and the counts on `dev`.

**Decisions and questions:** FQ104: five tabs for a cashier by default, where handoff 3 draws three. Counts written on the lines, and only above zero. New words (D6): the plan's list.

**Next:** Read its shots beside F19, F12 and F01; slices 8.6b to 8.6e's PRs, B31's, B30's, then this one.
