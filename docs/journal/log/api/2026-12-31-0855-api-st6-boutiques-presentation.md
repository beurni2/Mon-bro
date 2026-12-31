#### 2026-12-31 08:55 UTC · api · api/st6-boutiques-presentation · PR none

**Did:** `app.product_details` holds a product's details or a branch's own (migration `0113`), under the same life, reports and decision. `updateBranch` takes `presentation`, whole at each save: a note of 300 characters at most, a recording of at most thirty seconds, or neither; it doesn't send the address back to Studio's check. `getPublicStorefront` shows it while the page is published and not suspended; `getShopRecording` plays it to anyone there; `reportShopDetails` takes a report of it for a day after it changed; Studio hides it with whatever the shop said the same of itself since. `givesPhoneNumber` (`@monbro/domain/text`) refuses a phone number in the note, and leaves sizes, hours and amounts alone. A product's save now takes its branch before the recording, so two saves can't wait for each other. The web lane's part of S04 (`Présentation de la boutique`) is its own patch, but for one sentence corrected. Also recorded: PR #598's merge.

**Why:** the founder's specification asks for « Business description » and « Optional boutique voice presentation ». The same rows, life and moderation as a product's details (ADR-092) mean nothing new to learn for a shop or for Studio. No number, as the founder chose.

**Verified:** in the session, on Postgres: `shop-presentation` (15), `shop-details` in `db` and `catalog`, and 298 tests of their neighbours; the contract's 2 738; `packages/domain`'s; the app's 6 107, the site's and Studio's own tests, Studio's pages of the reports in a browser; the whole privacy matrix and leak scanner. A fresh reader, three times.

**Not verified:** nothing on `dev`. The app's field and recorder, and the site's part, come next.

**Decisions and questions:** FQ163: some eight digits that aren't a number are refused (« 24/12/2026 »); the shop writes them another way. A replaced recording is kept as a product's is (FQ157).

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot. Then `api/st6-price-drops` (`0114`).
