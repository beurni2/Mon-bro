#### 2026-12-31 19:29 UTC · api · api/st6-product-own-photos · PR none

**Did:** The server of a shop's own photos of a product. Migration `0115`: the purpose `product_photo`, `app.product_photo` and how many each set shows, and public copies for them in the table a page's photos have. `saveBranchProduct` keeps none to three, in order; `getBranchProduct` signs them for the staff; `compareDailyPrices` and `searchListedProducts` give buyers the public copies beside that shop's price; Studio's three operations on the reports sign them, and hiding takes off every other set of the product's with one of them. The worker makes the copies, and removes them when the product stops having the photo, the shop's page stops showing its photos or Studio hides it. The web lane's page of the reports is in this branch (its own patch). Storage's signatures are asked 250 at a time. `StudioDetailsReport.shown`'s description says that an offer never shows a photo. PR #605's merge recorded.

**Why:** the founder's words of 18:25 UTC on 31 December, and ADR-104, approved with PR #605 at 19:14 UTC.

**Verified:** in the session, on Postgres: `tests/src/catalog/product-photos.test.ts` (19), `tests/src/db/product-photos.test.ts` (6), and the 22 files around them; `decide.test.ts`, `supabase.test.ts`; the contract's tests; Studio's own 1 801 and its page's 14 in a browser; the whole privacy matrix and leak scanner. The query of `photosMoved` read by EXPLAIN over 200 000 sets: the product's index, no longer every photo. A fresh reader, every point answered.

**Not verified:** nothing on `dev` yet, and no real Storage: the copies there come with the first photo a shop adds.

**Decisions and questions:** none new. FQ168's default stands. During a deploy, the server from before may save a note without the photos the product had: the shop adds them again; minutes, on `dev` alone.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then tell the app thread and the web lane when it's on `dev`.
