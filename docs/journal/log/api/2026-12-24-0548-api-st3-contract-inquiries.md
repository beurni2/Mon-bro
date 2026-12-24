#### 2026-12-24 05:48 UTC · api · api/st3-contract-inquiries · PR none

**Did:** Said beside every count of what lasts 24 hours when the first of what it counts ends: `counted_until` also in `DailyPriceComparison` (its `shops` and `range`) and `PublicStorefrontView` (its `price_count`), one wording for all (`countUntil` in `packages/contracts/src/schemas/prices.ts`); `answers` and `answers_until` of `PriceInquiryPage` count every page of the list. Two examples added: a first price to end that isn't the lowest (`listDailyProducts`' `last_instant`) and a first page whose total counts the next page's answer (`listMyPriceInquiries`' `first_page`).

**Why:** A fresh review of these times, added after the slice's own review at the app lane's ask: past the hundredth row a page can't work the time out, every example gave the lowest price's own end, and the wording read as if a count couldn't change before its time.

**Verified:** `packages/contracts` 1,826 tests, `services/api/src/app.test.ts` 11, the app's `tests/api-shapes.test.ts`, the site's 58, Studio's 1,175, types, lint and format.

**Not verified:** The app's whole suite passed on the commit before (2,927); it runs again in `ci`.

**Decisions and questions:** None.

**Next:** `ci`, the PR, the founder's card.
