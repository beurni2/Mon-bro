#### 2026-12-29 19:07 UTC · app · app/st6-bigger-photos · PR none

**Did:** Corrected what a fresh review of `c6055d0f2` found (`docs/plans/stage-6-app-bigger-photos.md`, « Review »). « représentative » never covers the product: under the photo across a card or a page, and on a pack's card on the white under a picture that much smaller (`apps/mobile/src/ui/CatalogPhoto.tsx` `TILE_FOOT`, `squareIn`'s `foot`). A photo waiting for its next try no longer says it's lost while the app is behind a call or the control centre (`useTries`). A lost photo at the top of a card leaves the title its room, and one in a line has room for its words on a narrow phone. The plan says what the copies cost where they're larger.

**Why:** The review: no must-fix, two should-fix, six small ones. Since ADR-091 a photo without a label is the product itself, so a label lost or hidden would mislead.

**Verified:** Every suite of a page that shows a photo passes, with the Lab's and the screens' (39 suites). `tsc`, ESLint, Prettier and the copy lint pass. Looked at with the photos of `dev`, each made « représentative », in the session's browser at 390 points: Accueil, a plan's page, Le Prix du Jour's list and product, Mes réservations.

**Not verified:** On a real iPhone: the founder's look in Expo Go. The emulator loads no photo.

**Decisions and questions:** The entry of 18:56 said no test was loosened. One was: the opened photo's own label was no longer checked, only that « exacte » is absent. The label is now checked in the row, once opened, and on a plan's and a pack's card, to a buyer and to a shop (`tests/product-photos.test.tsx`, `product-photos-closing.test.tsx`).

**Next:** `ci` and the `app` run, an Expo Go link for the founder, then the PR.
