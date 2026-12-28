#### 2026-12-28 13:30 UTC · app · app/st6-guided-terms · PR #522

**Did:** On the pages where a shop writes its own words, M13's (`apps/mobile/src/screens/PlanDescribe.tsx`) and M06's (`src/screens/OfferGuide.tsx`), the line that says a try failed is brought into view each time (`src/ui/News.tsx`), and M06's words are held still while they're read, as M13's were. One test for each, in `tests/plan-guide.test.tsx` and `tests/offer-guide.test.tsx`.

**Why:** ux §03. On the pictures of `889965dbe` at 320 points and at 200 % text, that line was under the page's bar: the button stopped turning and nothing seemed to have happened. M06's page had the same fault since it was built.

**Verified:** A fresh review of this correction: one point, corrected (M06's words could be edited while they were read, so the page could move as the shop typed). The `app` run 52298051626 on `889965dbe`: against the last merged pictures, 8 pages moved, all M13's first page with its new line, and 15 are new, read at 390 and 320 points and at 200 %. `ci` was green on `680e7f40f` (52301533136). After the correction: 123 tests of the two pages and of M06 pass. Both new tests fail with the correction taken out. Types, ESLint and Prettier pass.

**Not verified:** The page moving on a real phone: the pictures are drawn with the line already there, and a page drawn so moves nothing. The live reading of a shop's sentence on `dev`.

**Decisions and questions:** M06's page is corrected here too, since it's the same line and the same correction.

**Next:** `ci` and the `app` run on this commit, then the coordinator's slot.
