#### 2026-12-27 13:49 UTC · app · app/st6-participation · PR #469

**Did:** A plan's price table has its first column wide enough again (`apps/mobile/src/screens/Plan.tsx`, `buyers` and `rest`): « 1 à 9 acheteurs » on one line at 320 and 390 points, with « 15 000 F CFA » and « Maximum » beside it.

**Why:** The pictures at 716290706 showed it (B16 and B20, F03 and F06 of handoff 8): this branch's correction for 320 points gave the second column a least width, which the layout added to its share. The first column was left with 48 points at 320, where « acheteurs » was cut in the middle, and 83 at 390.

**Verified:** Types, ESLint, Prettier and the copy lint clean; 79 of 79 tests of the plan's pages pass (plans, participation). The pictures at 716290706 read beside F01, F06 and F07, at 320 points and at 200 % text: 24 new ones, and 46 of main's 2,256 changed, all in B15 (the shop on each line, one notice) and in B16's and B20's table; nothing else of the app.

**Not verified:** The table's new widths in a picture: the `app` run on this commit makes them. On `dev` or on a phone: no plan can be joined there yet.

**Decisions and questions:** None. `ci`'s `privacy` job failed on dae5760b0, whose only change is this lane's journal (run 52116401724; four `sentinel` findings in getBranchFinances and listBranchPayouts, a planted sign-in code met by chance in one payout's answer); it passed on the same code at 716290706. The api lane has the details; this push runs it again.

**Next:** Read the new pictures of the table, write the evidence in the pull request, then the approval at its head and the coordinator's slot.
