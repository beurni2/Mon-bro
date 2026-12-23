#### 2026-12-23 01:52 UTC · api · api/st2-offer-sale · PR none

**Did:** The two specialist reviews' findings (`docs/GITHUB.md`, step 3). A shop that no longer answers a request keeps reading its offer as sold, whatever its buyer does next: `services/api/src/offer-states.ts` `branchState`, which `withdrawOffer` now asks instead of a rule of its own. Migration 0047, an index on `app.reservation (offer_id, offer_version)`. Five more tests, and `docs/plans/stage-2-offer-sold.md` corrected.

**Why:** Once a sale is made, only a reopened request can end `reserved`. A shop that had paused the product since read `withdrawn` when its buyer came back, so it learned of a revision it must not see (T65). The stock reviewer found no way to sell a unit twice, and asked for the second reservation's cancellation and lapse, a race and another shop's sale to be tested.

**Verified:** In the session, on fresh Postgres databases: `purchases` (27, 8 of them new), `dashboard`, `migrations`, `closed` and `db/reservations` (61 together); `offers`, `leads` and `moderation` (65); `reservations`, `threads` and `requests` (94); the contract's suite (1,619); the privacy matrix of demand (`matrix-demand.test.ts`) and the scanner's own tests: 26 of 26. With the first commit's rule put back, three of the tests fail.

**Not verified:** `ci` on this commit; nothing on `dev`.

**Decisions and questions:** No question. Once its request closes, or another offer is reserved, an offer sold reads as sold again to its shop, rather than `ended`: one rule for every shop, and it says nothing of eligibility.

**Next:** Push; `ci`; the PR; the founder's card; the squash, once the evaluation's run on `dev` has ended and PR #290 and its pins have merged; then a word to the app lane.
