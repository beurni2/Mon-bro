#### 2026-12-21 08:14 UTC · app · app/st2a-frames-requests-edit · PR #246

**Did:** Read the `app` run's shots of `72b8517` (50752700856, passed; `evidence` `app/st2a-frames-requests-edit/72b8517/app/`): part 8.4b's 17 states beside F21 to F37, B06 / Étape 1 and B07 / Aperçu boutique, and the review states at 320 points and 200 %. Each is as drawn but for the differences on its row. Fixed two: the budget before (`apps/mobile/src/screens/Publish.tsx` `PrivateBudget`) at the body's size, semibold and grey, as F25 draws it, and the struck values before in grey (`src/screens/Edit.tsx` `Changed`). Wrote one more difference on the review rows (`design/reference/INVENTORY.md`): nested in « Ce qui change », the product card's kind tag takes two lines at 390 points, the photo's box being wider than the frames'; F21's at 320; F25's row no longer names the photo box.

**Why:** Each state is checked against its frame on Android before the founder's card (slice 8's rule).

**Verified:** `tests/edit.test.tsx`, `tests/screens.test.tsx`, `tests/publish.test.tsx` and `tests/compose.test.tsx` (1 046 tests) pass; TypeScript and Prettier pass; the journal's checks pass on this commit.

**Not verified:** This commit's shots (its `app` run). TalkBack and VoiceOver need the founder's phone.

**Decisions and questions:** The photo box at the frames' 104 points comes in a branch of its own right after this one, as planned, since it changes B05, B06, B09, B22 and B23 too.

**Next:** This commit's `ci` and `app` green, its shots of F25 and the struck values read; Evidence into the PR, `mergeable_state` and a trial merge, then the founder's card with the new words.
