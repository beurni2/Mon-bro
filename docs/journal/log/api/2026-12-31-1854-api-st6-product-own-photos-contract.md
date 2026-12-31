#### 2026-12-31 18:54 UTC · api · api/st6-product-own-photos-contract · PR none

**Did:** The contract and its mock for a shop's own photos of a product: the purpose `product_photo` (`createUpload`), `photo_upload_ids` in `BranchProductDetailsSave` (none to three, in order, left out for the same ones), `photos` in `BranchProductDetails` (signed for the staff), in the new `ShopProductDetails` beside a price (public copies, no id) and in `StudioDetailsReport`. A shop's presentation gets shapes of its own, `BranchPresentation` and `BranchPresentationSave`, and offers keep `ShopDetails`, so neither can carry a photo. The plan, ADR-104, FQ168, T14 and T71. PR #600's merge recorded.

**Why:** the founder's words of 18:25 UTC on 31 December: « … also add the option where a merchant can add his own photo of a product he has chosen max 3 ». The contract goes first so the app's pages can start.

**Verified:** in the session: the contract's 2 754 tests; the 69 of the files that refuse the photos meanwhile, on Postgres; the app's 6 157, the site's and Studio's own tests and the three apps' types; the whole privacy matrix and leak scanner. A fresh reader.

**Not verified:** nothing on `dev`: the server doesn't keep a photo yet.

**Decisions and questions:** ADR-104 (T71's exception, and the worker's removal of these photos' public copies) and FQ168, both for the founder with this pull request. On a product sold new only: buyers find a shop's details beside a price of the day, which a used one doesn't have.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot. Then the server, on `api/st6-product-own-photos`, with migration `0115` and the web lane's patch of Studio's report.
