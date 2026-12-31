#### 2026-12-31 09:16 UTC · api · api/st6-price-drops · PR none

**Did:** `priceDrops` moved from `services/api/src/shop-news.ts` to `services/api/src/price-drops.ts`, which the news and Studio now share; it says of each drop whether it's `held`: more than half off, and not shown yet. `listMyShopNews` leaves those out. `listStudioPriceDrops` lists them for support and administrators; `showStudioPriceDrop` shows one, an administrator's, at the version read; `getStudioOverview` counts them (`price_drops`). Migration `0114` keeps who showed which amount (`app.price_drop_shown`) and lets Studio's trail name it. The web lane's page « Baisses de prix » and its line in « À traiter » are its own patch. Two lines left from the slices before: FQ52 says that shops have pages of their own, and `infra/site/fly.toml` what the site's server reads from Storage.

**Why:** the founder's specification: « Repeated price manipulation: Suppress suspicious price-drop events for review », in the smallest way that does it: one list, one button, and nothing to do when it's a mistake.

**Verified:** in the session, on Postgres: `studio/price-drops` (11), `db/price-drops` (2), and 121 tests of their neighbours; the contract's 2 754; the app's, the site's and Studio's own tests, Studio's page in a browser; the whole privacy matrix and leak scanner. A fresh reader.

**Not verified:** nothing on `dev`; the list's time over many prices, which Stage 8 measures.

**Decisions and questions:** FQ163: a price nobody showed is still a price the shop asks once it has counted six hours, and a smaller cut after it is told from it.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot. Then the lanes' pages of « Mes boutiques », and the founder's plan on 2 January.
