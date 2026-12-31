# Stage 6: a plan's first price is its « Prix de départ »

Api lane, 31 December 2026. The founder, the same day at 19:50 UTC, with a picture of a plan's prices: « I want the wording to be like this, but remove maximum: 7500 F, because there are so many prices and it becomes confusing. And also during the plan creation remove the prix de depart cause a partir de 1 is already le prix de depart ».

Sources: that message; M13, M14, B15, B16, S06; ux §11; spec §10; T1, T9, T28, T31, T54, T67; ADR-085, ADR-087, ADR-095, ADR-107; FQ154. Branch `api/st6-first-price`. No migration.

What people read is the app lane's and the web lane's (ADR-106, which also changes T28): « Prix de départ », crossed out once the price is below it, is the plan's own first price, and « Maximum : … » leaves the price panels. This is the server's part.

## What changes

- **A plan says no other starting price.** `starting_xof` leaves every answer: to buyers and guests, to its shop, to Studio, on plans published today and before. The first of its prices is `maximum_xof`, always the first of `tiers`; the pages read that one.
- **A shop's form that still sends one is answered as if it hadn't.** Nothing judges it, the preview leaves it out, the terms' hash doesn't cover it, and a publication keeps nothing of it. So an app from before keeps working. A draft checked on the server from before and published on this one answers PREVIEW_STALE, and the form checks it again. A request sent again with the same key and body gets the answer it had, `starting_xof` included if it was made before, as T54 asks.
- **« Prix de départ 7 500 » in a shop's own words is its price from one piece** (`services/api/src/ai/campaign.ts`), as « au départ » was. The words were left for the shop to write, because they could mean two prices. Still left for it: « prix normal », « le vrai prix », « prix d'origine », which say what one costs without the plan; a « prix de départ » other than the price said to be the first, or with words between them that make it another's (« prix de départ sans le plan, 18 000 »); and anything else « de départ » (« une mise de départ de 5 000 »). No instruction to the model changes, so no new evaluation is needed.

## What stays for now

- **The app fills no price while a shop's words hold « prix de départ »** (`apps/mobile/src/pro/planSaid.ts`). Its pull request takes that off, and the new reading shows then.
- **The contract names the field**, optional, as no longer said, and its examples keep it, because the app's and the web's tests read them; once their pages don't, both go, from the answers first. A draft may send one for as long as an app from before may.
- **The column stays** (`db/migrations/0105`), empty in new plans, with what a few plans on `dev` had. Nothing reads it.

## Tests

- `tests/src/pro/campaign-reads.test.ts`: a price a shop gave, today or before, is in no answer, and the first price is the most anyone pays; a plan from before the rule on its minimum says no price for fewer pieces.
- `tests/src/pro/campaign-drafts.test.ts`, `services/api/src/campaign-terms.test.ts`: a draft with one is what it is without, even with one that was refused.
- `services/api/src/ai/campaign.test.ts`: the words, one by one.
- The privacy matrix plants one in a plan's row, for nobody to read.
