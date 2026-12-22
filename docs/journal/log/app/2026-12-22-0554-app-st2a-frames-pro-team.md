#### 2026-12-22 05:54 UTC · app · app/st2a-frames-pro-team · PR none

**Did:** A member's masked number (« +226 •• •• •• 27 », `apps/mobile/strings/pro.json` `staff.number`) has no-break spaces between its groups, so it never breaks over two lines. Read part 8.6e's Android shots.

**Why:** At 200 %, M21 / Invitation retirée's title broke inside the number, after « •• •• ». A number split over two lines reads as two.

**Verified:** The `app` run on `0bea360`: M17's, M20's and M21's states beside F39 to F55 and R07 at 390 points, 320 points and 200 %, as drawn but for that line. `tests/pro-words.test.ts` asserts the number with its no-break spaces; it, `tests/staff.test.tsx`, `tests/screens.test.tsx` and `tests/lab.test.ts` pass (1,092 tests).

**Not verified:** The title at 200 % with the fix: the next `app` run (`M21-invitation-retiree-390-200.png`). TalkBack and a phone.

**Decisions and questions:** None.

**Next:** Once 8.6d is on `main`: `main` merged in, `ci` green, the PR.
