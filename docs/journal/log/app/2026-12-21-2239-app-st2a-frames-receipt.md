#### 2026-12-21 22:39 UTC · app · app/st2a-frames-receipt · PR #258

**Did:** Opened [PR #258](https://github.com/beurni2/Mon-bro/pull/258) at `998f7a3` (`main` at `628624f` merged in) once its `ci` passed, the founder assigned. Put right the fix of the lost word: a narrow no-break space after each row's label and value and the receipt's fee labels (`apps/mobile/src/ui/Txt.tsx` `ROOM`), given back at the right edge (`ROOM_MARGIN`), in place of the last commit's space. `docs/LIMITATIONS.md`'s row now gives the cause as it is.

**Why:** A fresh subagent's review of `70b497a` found its cause wrong and its space without effect. Android 15 and later break a `TextView`'s lines by the letters' ink; React Native 0.88.1 measures by their advances; a space at a line's end counts in neither. Only the rows' smaller gap had fixed « Variante », so another value ending in « f » could still lose its last word.

**Verified:** In React Native's source (`TextLayoutManager.kt` declares `setUseBoundsForWidthMethod` and never calls it; every text here has a line height, so none is measured as a plain line) and in the font: « … neuf » is 890.9 pixels by its advances, 892.4 by its ink, in a box of 891; 896.6 with `ROOM`, in 909. The whole app suite: 2 404 of 2 405 passed, the one failure a fee label's exact words, now asserted with `ROOM`; B24's tests pass after it. TypeScript, ESLint and Prettier pass. `ci` 50910482606 passed on `998f7a3`; `ci`, `web`, `app` and `deploy-dev` passed on `main` at `628624f`.

**Not verified:** The rows on the emulator with `ROOM` (this commit's `app` run).

**Decisions and questions:** Mes préférences shows the buyer's name in a box as wide as its words; `ROOM` goes there with part 8.5c, which draws that screen.

**Next:** This commit's `ci` and shots; the PR's Evidence and Ready; `mergeable_state` and a trial merge; the founder's card.
