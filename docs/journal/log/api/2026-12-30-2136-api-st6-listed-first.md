#### 2026-12-30 21:36 UTC · api · api/st6-listed-first · PR none

**Did:** `searchListedProducts`, contract, mock and server: by words or by a catalog entry, for a quantity, at a price or below, in the zones named. `services/api/src/listed-products.ts` reads `app.prices_counted` once, at one time, and gives the first fifty with their shops, the whole count, what's above and from how much. `entriesNamed` and `entryCards` (`services/api/src/catalog-search.ts`) say what a request could name when nothing is at that price: first the products listed above it. `requirementsIn` (`services/api/src/intents.ts`) is taken out of `keptRequirements`, which answers as before. ADR-094, FQ159; T8, T28, T66 and CLAUDE.md's line amended; FQ51, FQ52 and FQ105 point to it. Also recorded here: PR #582's merge, and the first real recording heard on `dev` (the founder's « Yes I hear it », 21:04 UTC on 30 December, in the web thread).

**Why:** the founder, on 30 December at 21:09 UTC: « if the item is found and is inferior or equal to the buyer price just show the these listed item and their seller », so that shops don't answer every request.

**Verified:** in the session, on Postgres: `tests/src/requests/listed-products.test.ts` (9), `daily-prices.test.ts` and `requests.test.ts`, `tests/src/catalog/catalog-search.test.ts`; the contract's 2 705 tests; the whole privacy matrix and leak scanner on the final version. One fresh reader: what they found is corrected, and the PR says each point.

**Not verified:** nothing on `dev`; the app's pages over it come from the app lane.

**Decisions and questions:** ADR-094 and FQ159 are new. The founder's two choices are recorded there: only prices confirmed in the last 24 hours show, and a shop never reads the price a buyer asks for.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then the requests to a category (`api/st6-category-requests`).
