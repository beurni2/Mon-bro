#### 2026-12-21 09:54 UTC · app · app/st2a-frames-photo-head · PR none

**Did:** Recorded PR #246 (slice 8.4b, B08's edit) squash-merged as `d4432bf` at 09:49 UTC at the founder's approval of `69e62ac` and the coordinator's go; `main`'s `ci` 50773732849, `deploy-dev` 50773732974 and `app` 50773732885 were running at this commit. Built the catalog product's head once, as every handoff 4 frame draws it (`.mediahead`): `apps/mobile/src/screens/Find.tsx` `MediaHead`, `KindTag` and `EntryPhoto`'s small box (126 points wide, times the text scale above 100 %; at least 128 tall; 12-point words; the kind's pill on the surface; a 1-point dashed edge in the control colour); the badge or label above the head on B05's families, B06 to B08's product and B05's guided row, B07's preview keeping it in the head as part 3's F22 to F24 draw it; B09's offer, B22, B23 and B24 on the same head. 14 tests in `tests/screens.test.tsx`; 22 inventory rows' notes; the plan's section "The catalog product's head".

**Why:** The app drew the head six ways, its photo box about 146 points wide because its 14-point words set its width, so titles took two lines where the frames take one, and the badge sat in the words' column where every frame but B07's puts it above (`docs/plans/stage-2a-app-frames.md`; T50).

**Verified:** The whole app suite on `main` at `d4432bf` with this change: 2 350 tests in 76 suites pass; the 14 new tests, and 11 mutations of the new code each failed them; `tsc`, ESLint and Prettier pass. A fresh subagent's review: 1 must-fix, 5 should-fix, the nits: all fixed or written in the plan.

**Not verified:** The emulator's shots (the `app` run of this commit); « représentative » on one line at 130 % on Android; TalkBack and VoiceOver on a phone.

**Decisions and questions:** The frames' column is 126 points (part 3's later rule); the rows' « 104 » was its older one, and part 1's `style.css` still draws 103 points centred: the guided row follows parts 3 to 5, written on its row. The column grows with the text scale so the pill's word never breaks. Espace Pro's photo, B23's ready head and B22's semibold line stay for parts 6 and 5.

**Next:** `ci` green, the PR, its number and `main`'s runs on `d4432bf` in a journal-only commit, the shots beside the frames, the founder's card.
