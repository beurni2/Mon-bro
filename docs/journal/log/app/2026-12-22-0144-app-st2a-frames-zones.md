#### 2026-12-22 01:44 UTC · app · app/st2a-frames-zones · PR none

**Did:** After merging `main` at `30de190` (slice 8.5b, PR #258) into the branch: the narrow no-break space that keeps a row's last word on Android 15 and later is now a small text inside the words (`apps/mobile/src/ui/Txt.tsx` `Room`, 6 points, `ROOM_MARGIN` -0.72), used by `Rows`, the receipt's fee labels and, new, the names in Mes préférences' card (`MyPreferences.tsx` `Row`, with `HANG`). `docs/LIMITATIONS.md`'s row of 2026-12-21 names it. Recorded PR #258's merge.

**Why:** PR #258's Evidence promised it: at the words' own size the room took 1.9 points, so a value on two lines ended 2 points past its rule, and « Activation du service » (M02) took two lines at 320 points.

**Verified:** 2 425 tests in 76 suites, TypeScript, ESLint, Prettier and the copy lint; the room's advance (0.12 em) and the label's width read from the fonts; a fresh subagent's review: no must-fix, 1 should-fix and 5 nits, fixed but one (a bold « ĩ » at the end of a value).

**Not verified:** the shots of this commit: the workflow draws them after the push; no phone (FQ32).

**Decisions and questions:** none new.

**Next:** `ci` green, the PR, its shots read against `main`'s on `30de190`, the founder's card, the coordinator's go.
