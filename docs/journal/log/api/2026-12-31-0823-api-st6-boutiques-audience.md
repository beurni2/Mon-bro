#### 2026-12-31 08:23 UTC · api · api/st6-boutiques-audience · PR none

**Did:** `services/api/src/storefront-audience.ts`: `recordStorefrontVisit`, public, adds one to the branch's day when a published shop's page, or one of its products, is opened; whoever works for the merchant gets the same answer and isn't counted, and a session that lapsed is told so. `getShopAudience`, for the owner and the managers there: the followers now, those since the first of the month in Ouagadougou, the month's visits and products opened. Migration `0112`: `app.storefront_day`, two totals per branch and day that only grow, and an index of who follows a branch, to count them. Its place in T24's order. No operation is planned without its server any more. Also recorded: PR #597's merge.

**Why:** the founder's « Mon audience ». Totals are all a shop needs, and what isn't kept can't leak: a line per person would tell a shop who looks at it.

**Verified:** in the session, on Postgres: `shop-audience` (8), `storefront-days` (2), and their neighbours: the storefront, Favoris, the shops, `upgrade`, `migrations`, `closed`; the contract's 2 738; the apps' own tests on the contract; the whole privacy matrix and leak scanner. A fresh reader, twice.

**Not verified:** nothing on `dev`. Nothing calls it yet: the app's and the site's parts come next.

**Decisions and questions:** FQ163: openings, not people. Anyone can send visits, so the totals decide nothing, and a limit by address must come before the pilot (R3 in `docs/plans/stage-3-api.md`).

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot. Then `api/st6-boutiques-presentation` (`0113`).
