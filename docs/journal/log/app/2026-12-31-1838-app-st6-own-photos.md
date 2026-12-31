#### 2026-12-31 18:38 UTC · app · app/st6-own-photos · PR none

**Did:** A shop adds up to three photos of its own to a product it lists. M07: « Vos photos · facultatif » under the product's name (`apps/mobile/src/screens/OwnPhotos.tsx`, `src/pro/ownPhotos.ts`), saved with the page (`src/pro/ProductPageFlow.tsx`). B11 and B05: « Photos de la boutique » in that shop's card (`src/screens/ShopSays.tsx`, `src/requests/shopSays.ts`), read by `src/api/shopDetails.ts`. Five Lab states, their inventory rows, the plan `docs/plans/stage-6-app-own-photos.md`, ADR-105, FQ169.

**Why:** the founder, 31 December 2026, 18:25 UTC: « add the option where a merchant can add his own photo of a product he has chosen max 3 », beside the photos already existing. The shapes were agreed with the api lane at 18:29 UTC (its ADR-104).

**Verified:** `tests/own-photos.test.tsx` (12 tests) and eight more of the app's suites, 223 tests; eslint; the copy lint; the typecheck with the agreed fields added to the contract by hand, not committed.

**Not verified:** the typecheck without them fails until the api lane's contract is merged in, so `ci` can't pass on this commit; the whole app suite; the Android pictures; anything on `dev` or on a phone.

**Decisions and questions:** ADR-105; FQ169, with its default.

**Next:** read the `app` run's pictures of the new states, show the founder, then merge the api lane's contract from `main`.
