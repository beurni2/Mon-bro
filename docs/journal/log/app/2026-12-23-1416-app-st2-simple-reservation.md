#### 2026-12-23 14:16 UTC · app · app/st2-simple-reservation · PR none

**Did:** The simplification's part 5 (`docs/plans/simple-reservation.md`): « Ma réservation » holds the pickup code: `/retrait/[id]`, `PickupFlow.tsx` and the second page go; `src/requests/ReservationFlow.tsx`, `src/screens/Reservation.tsx`, and the code's rules whole in `src/requests/usePickupCode.ts`. The receipt leaves out what is at zero but « Reste à payer »; « Mon avis » is its own page (`src/requests/ReceiptFlow.tsx`). 3 Lab states fewer.

**Why:** The founder chose it fifth of seven (by card, 2026-12-23, 02:34 UTC): one reservation had two pages, each with its own words for the same states.

**Verified:** The whole app suite passes (2,893 tests); TypeScript, ESLint, the copy lint and Prettier pass. The suite ran on the same app code before PRs #303 to #305, Studio's and the api lane's, reached `main`; on this tree, TypeScript and the seven suites this part touches (`pickup`, `reserve`, `receipt`, `shop`, `api-shapes`, `lab`, `screens`: 1,456 tests) pass. One fresh subagent, the two old pages read line by line, before the first commit: 2 must-fix, 5 should-fix and small points, all fixed or answered in the plan, each fix with its test.

**Not verified:** The Android screenshots (this push's `app` run), TalkBack, VoiceOver, a phone, `dev`.

**Decisions and questions:** KD20 in `design/reference/INVENTORY.md`; the receipt's missing zeros are said in the PR, for its approval. Records PR #307's merge and `main`'s runs on #306, all passed. A correction: the message of #306's squash (`55d3e9f8a`) names #302's approval by mistake (`f84d5c3`, 11:38 UTC); #306 was approved at `d64d416` at 12:54 UTC, as section 1 says.

**Next:** Read its shots, open its PR, the approval, the merge; then part 6 (`app/st2-simple-home`), from `main` once this is on it.
