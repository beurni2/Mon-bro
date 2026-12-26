#### 2026-12-26 17:59 UTC · web · web/st4-corrections-read · PR #431

**Did:** Corrected the order of the steps in a page test: « S07 / Joindre une preuve: a page left while the file is checked attaches nothing » (`apps/studio/e2e/proofs.spec.ts`). It makes the file ready once the page has been left, and no longer just before.

**Why:** `ci` (51984999379) failed on it at `492fe0e`, a commit of the journal alone; it was green on `6e0d424`. The page asks about its file every two seconds. On a slow machine it asked after the file was made ready and before the page was left, so it attached it, as it should: the test was wrong, not the page.

**Verified:** With two seconds added between the two steps, the old order fails three times of three, with the same words as `ci`; the new order passes twelve times of twelve; and with a page made to go on asking after it's left, the new order still fails, three times of three. `journal_check.py --branch`.

**Not verified:** `ci` on this commit. `web` (51983067987) took the screenshots of `6e0d424`, on `evidence`; this commit changes no page.

**Decisions and questions:** None.

**Next:** `ci` green on this commit, then the founder's approval at it by decision card, and the squash on the coordinator's go.
