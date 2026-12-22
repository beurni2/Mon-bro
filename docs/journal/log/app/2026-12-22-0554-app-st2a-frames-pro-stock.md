#### 2026-12-22 05:54 UTC · app · app/st2a-frames-pro-stock · PR none

**Did:** Gave M11 / Hors connexion's Lab state F30's time of the last refresh, « 2 décembre à 09:30 » (`apps/mobile/src/lab/registry.tsx` `history`), where it said 08:40. Read part 8.6d's Android shots.

**Why:** A state's screenshot is compared with its frame, and F30's last movement is at 09:05: a stock read at 08:40 couldn't show it.

**Verified:** The `app` run on `8636a7e`: M11's and M12's states beside F29 to F38, R02 and R03 at 390 points, 320 points and 200 %, as drawn but for that time. `tests/lab.test.ts`, `tests/stock.test.tsx` and `tests/screens.test.tsx` pass (1,049 tests).

**Not verified:** The state's shot with the new time: the next `app` run. TalkBack and a phone.

**Decisions and questions:** None.

**Next:** Once 8.6c is on `main`: `main` merged in, `ci` green, the PR.
