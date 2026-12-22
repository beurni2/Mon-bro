#### 2026-12-21 21:58 UTC · app · app/st2a-frames-receipt · PR none

**Did:** Read `7b821b0`'s shots beside F11 to F22, V02 and the two states that keep handoff 3's frames. Fixed the one fault they showed: at 390 points « Variante » lost « neuf » on Android. A row's value now carries the room a badge's words get (`apps/mobile/src/ui/Card.tsx` `Rows`, `BADGE_ROOM`), and the receipt's rows are 8 points apart, so the variant and its room keep to F11's one line. `docs/LIMITATIONS.md` says the trap. Recorded `main`'s runs on `ec62536`.

**Why:** The receipt must say the condition the buyer paid for; a word that isn't drawn is worse than a second line (ux §21, T50).

**Verified:** The shots at 390 points, 320 points and 200 % (`evidence` `app/st2a-frames-receipt/7b821b0/app/`, `app` run 50899701489). The words measured with the frames' font: 890.9 pixels in a box of 891; with a space, 900.5 in 903. The whole app suite on the change: 2 404 of 2 405 passed, the one failure the row's exact words, now asserted with the room; B24's 49 screen tests pass after it. TypeScript, ESLint and Prettier pass.

**Not verified:** The row on the emulator after the fix (this commit's `app` run). `ci` stays red at its audit until the api lane's PR #257 is on `main`.

**Decisions and questions:** None.

**Next:** Read the row in this commit's shots; once PR #257 is on `main`, merge `main` in, `ci` green, the PR, its number in a journal-only commit, the founder's card.
