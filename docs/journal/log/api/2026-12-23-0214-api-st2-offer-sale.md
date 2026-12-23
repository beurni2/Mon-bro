#### 2026-12-23 02:14 UTC · api · api/st2-offer-sale · PR none

**Did:** A fresh review of the last commit's fixes, and its four findings. `declineOffer` answers STATE_CONFLICT for an offer its shop still reads as sold (`services/api/src/offer-states.ts` `branchReads`, which `withdrawOffer` asks too). `standings` says whether the request's terms still take the offer, take its branch from another product alone, or don't admit the branch: an offer sold leaves `reserved` in the first two cases, and only the last keeps it. Two contract sentences (`declineOffer`, `StudioIntent.offers`). `docs/plans/stage-2-offer-sold.md` corrected.

**Why:** `docs/GITHUB.md` step 5 asks for a new review when the fixes change a lot. It found that a decline once the request had been opened again and closed gave the shop `declined` and an `offer.declined` event, which after a sale only a reopening allows (T65). It also found that a shop selling the same product new and used, its new one paused, read « Offre réservée » on a lead open to it.

**Verified:** In the session, on fresh Postgres databases: `purchases` (28); `dashboard`, `leads` and `moderation` (42); `offers` and `threads` (51); `reservations` and `requests` (71); the contract's suite (1,619); the app's guard of the contract's examples (40); eslint and types; the privacy matrix of demand and the scanner's own tests: 26 of 26. Three broken copies of the rule (no check on the decline, the rule by product, the rule by the product's state) each fail these tests.

**Not verified:** `ci` on this commit; nothing on `dev`.

**Decisions and questions:** No question. A buyer who declines an offer sold while its shop still reads it as sold gets STATE_CONFLICT, as on a reserved one: the offer can't be reserved then either.

**Next:** Push; `ci`; the PR; the founder's card; the squash, once the evaluation's run on `dev` has ended and PR #290 and its pins have merged; then a word to the app lane.
