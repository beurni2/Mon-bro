#### 2026-12-29 08:10 UTC · app · app/st6-day-prices · PR none

**Did:** After a first look at the pages. The pale green ground is no longer under each amount on B11 and B09: one a card made the page heavy, and three shops now show where two did. A large product photo lies on white to both edges (`photoCard` in `apps/mobile/src/ui/CatalogPhoto.tsx`), on a plan's page too. `tests/product-photos.test.tsx` follows B11: its photos are large and side by side, as on a plan's page, and when only the photo being looked at is left, it stays open.

**Why:** The founder's « less administrative, more commercial, visually polished »; and a square photo on white left two cream bands beside it.

**Verified:** 94 tests of the two pages, of Accueil's prices and of the photos pass, two of them corrected. Read at 390 and 320 points and at twice the text size: nothing is cut. Types, ESLint and Prettier pass.

**Not verified:** The emulator's pictures: this push's `app` run. The founder's word on the pictures, sent at 08:09 UTC.

**Decisions and questions:** The pages were drawn in the session's own browser, from the app's code bundled with React Native for the web, outside the repository: it shows a Lab state in seconds, at any width and text size. It replaces neither the emulator's pictures nor a phone.

**Next:** The founder's corrections, a fresh review, then the PR. Meanwhile, part 2 of the plan.
