#### 2026-12-31 18:53 UTC · app · app/st6-own-photos · PR none

**Did:** Fitted a shop's own photos to the api lane's contract (`api/st6-product-own-photos-contract` at `1dd18787e`): the block stands on a product sold new only (`src/pro/ProductPageFlow.tsx`), the buyers' details are `ShopProductDetails` (`src/api/shapes.ts`), and words Studio took off with a photo, typed again alone, are said to change nothing. A buyer's small photos have a line around them, as the shop's have (`src/ui/CatalogPhoto.tsx`).

**Why:** the contract refuses photos on a used product, which has no price of the day to show them under (ADR-104). White photos on a white card had no edge.

**Verified:** with that contract laid in the working tree, not committed: the typecheck; `tests/own-photos.test.tsx` (14 tests), `tests/product-details.test.tsx`. The pages drawn in a browser from the Lab, with real photos, and read.

**Not verified:** `ci` can't pass before the contract is on `main`; the whole app suite; the Android pictures; anything on `dev` or on a phone.

**Decisions and questions:** ADR-105 says new only, after ADR-104.

**Next:** read the `app` run's pictures of the new states; merge `main` in once the contract and `app/st6-simple-boutique` are there; the whole suite; a fresh review.
