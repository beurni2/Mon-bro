#### 2026-12-29 02:25 UTC · app · app/st6-product-photos · PR none

**Did:** The app reads a plan's prices whichever buyer they start from: the first one, as today, or the plan's minimum of buyers, as the server will send them (`apps/mobile/src/api/shapes.ts` `areSteps`; one price alone is allowed). Two tests that wrote the contract's example amounts out now read them from the example (`tests/api-shapes.test.ts`, `tests/shop-plan.test.tsx`). `main` was taken in just before, with the server's part of a product's photos (PR #547, `a5124c1d2`). The plan's four pictures are read.

**Why:** A plan's highest price becomes the one at its minimum (the api lane's `api/st6-highest-price`, after this branch): a phone that has this version keeps reading plans on the day the server changes (T9's guards refuse a shape they don't know). The steps still have to rise in buyers and fall in price, with no gap.

**Verified:** ESLint, Prettier and the copy lint pass. On `main`'s contract: types clean; `tests/api-shapes`, `product-photos`, `product-photos-closing`, `photos` and `shop-plan` pass, 184. With the api lane's next contract laid over for a check and taken out again: `api-shapes` and `shop-plan` pass, 117. The `app` run on `848fc9ea1` (52424554857) is green: `B11-plusieurs-photos`, `B11-photo-ouverte`, `B16-plusieurs-photos` and `M07-variante-photos` read at 390, 320 and 200 % text; the 2,511 other pictures are unchanged but for three pages of M08 and M09, where an empty price field is a few points taller, as in earlier runs.

**Not verified:** A product with several photos on `dev` or on a phone; TalkBack and VoiceOver. The Lab has no real photo, so its pictures show the missing-photo state (FQ19, FQ56).

**Decisions and questions:** None.

**Next:** `ci` on this push, then the PR.
