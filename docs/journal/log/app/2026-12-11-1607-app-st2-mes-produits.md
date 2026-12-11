#### 2026-12-11 16:07 UTC · app · app/st2-mes-produits · PR none
**Did:** Looked again at the M07 shots of `app` run 48812542470 on `a84505c`: every fix of the last commit shows (F04's "Voir les produits du catalogue" whole, the role under each header, F05's pages, F06, F09, F10, F11), and B02, M21 and M20's buttons unchanged by `HANG`. At 200 % text (F06, F07) the photo's 104-point box broke "catalogue" and "disponible" mid-word: `CardHead` now puts the photo under the title, full width, when the text is large for the screen (`useStacked`, now exported by `src/ui/Card.tsx`, the rule that stacks label and value rows), as handoff 3's F38 draws F05 at 200 %.
**Why:** A word cut in two at 200 % fails T51 and the frame.
**Verified:** `CI=1 npx jest` (34 suites, 848 tests; `tests/screens.test.tsx` "%i points at text ×%d, a product card's head %s": stacked at 390 ×2 and 320 ×1.3, beside at 390 ×1.3 and 320 ×1), typecheck, eslint, prettier, the copy lint; the 320 sheet showed no cut word.
**Not verified:** This commit's 200 % shots, until its `app` run.
**Decisions and questions:** None.
**Next:** `ci` here; the PR (assigned, subscribed), a journal-only commit with its number, this commit's 200 % shots, `mergeable_state` and a trial merge, the founder's card.
