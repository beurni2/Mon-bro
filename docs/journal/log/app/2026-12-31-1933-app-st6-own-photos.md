#### 2026-12-31 19:33 UTC · app · app/st6-own-photos · PR none

**Did:** Fixed the one finding of a privacy reviewer at `e351af1`: photos are read by `ownProductDetails` and `shopProductDetails` alone (`apps/mobile/src/api/shopDetails.ts`), for a product's page and beside a price. A branch's own words, kept in the phone's cache, and an offer's never take a photo, whatever an answer holds.

**Why:** T9, T14. The contract sends none there, so nothing leaked; the app's own guard was gone.

**Verified:** the typecheck; eslint; `tests/own-photos.test.tsx` (its new test), `api-shapes`, `product-details`, `daily`, `listed`, `presentation`.

**Not verified:** the whole suite since (`ci` runs it); the Android pictures; anything on `dev` or on a phone.

**Decisions and questions:** None. The reviewer also noted, as before this branch, that a photo goes up with what the phone wrote in it, which the server strips before anyone reads it (T14).

**Next:** the `app` run's pictures read; the PR.
