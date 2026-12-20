#### 2026-12-20 21:39 UTC · app · app/st2a-frames-buyer · PR #236

**Did:** Read the `app` run 50678814552's shots of `c32669d` (`evidence` `app/st2a-frames-buyer/c32669d/app/`) beside part 3's F01 to F17, and the 200 % and 320-point shots of the same states: each as drawn. One change: at large text for the screen « Fixée par le produit » goes under its label (`apps/mobile/src/screens/Compose.tsx` `FixedValue`, `useStacked`), as `Rows` stacks a value; no shot reaches « Tes caractéristiques » at 200 %, and beside the tag a catalog's one-word label had a third of the card's width. B06 / Modèle's row and the plan say so.

**Why:** T51: text up to 200 % with no word broken; slice 3b's M07 rows broke mid-word in the same place (`docs/journal/app.md`, "Rows stack at large text").

**Verified:** `tests/screens.test.tsx` "a fixed value's head" (4: stacked at 390 points ×2 and 320 points ×1.3, beside at 390 ×1.3 and 320 ×1); with the tag kept beside its label the two stacked cases fail. The eight suites that draw B06's form (`compose`, `edit`, `find`, `guided`, `lab`, `mine`, `publish`, `screens`): 1 105 tests pass. `tsc --noEmit`, ESLint and Prettier on the two files pass.

**Not verified:** The tag stacked on a phone at 200 %: no Lab shot scrolls to « Tes caractéristiques ».

**Decisions and questions:** None.

**Next:** `ci` and `app` on this commit, the shots into PR #236's Evidence, `mergeable_state` and a trial merge, the founder's card with the three new words; the coordinator's go before merging.
