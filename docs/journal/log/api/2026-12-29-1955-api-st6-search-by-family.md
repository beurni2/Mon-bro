#### 2026-12-29 19:55 UTC · api · api/st6-search-by-family · PR none

**Did:** `matching` (`services/api/src/catalog-search.ts`) decides by the filters themselves whether the list holds variants alone, and then reads each variant's words with its family's, for the word starts and the stems. `searchCatalog` and `listCatalogBrands` do so now; Le Prix du Jour's list and guidance did it by a parameter, which is gone. The contract's two descriptions, ADR-041 (an update line) and the Stage 2 catalog plan say it. No migration. This entry also records PR #572 (a product photo's own shape), merged as `48c3f7f` at 19:07 UTC on the founder's card, passed on `main` and read on `dev`: the Hisense's photos answer 900 by 563, 900 by 1200, 900 by 900 and 900 by 1200.

**Why:** Mes produits searches variants alone, and a variant answered to its own words only. The founder's two products on `dev` are named by their brand and model, in the families « savon » and « sucre », so neither word found them.

**Verified:** in the session: `tests/src/catalog/catalog-search.test.ts` on Postgres, 32 tests of which 8 are new (the family's title, alias and stem; a brand, a family, a shop type; the total and the pages; an exact model first; a draft's words never; « maïs »; the brands; an archived family; a list that holds families unchanged); all eight fail over the code as it was. `tests/src/requests/daily-prices.test.ts` and `price-guidance.test.ts` pass unchanged. The whole privacy matrix; the contract's tests, lint and types. Over 5,000 made-up variants a search takes about 125 ms, and took 75.

**Not verified:** nothing on `dev`: « savon » and « sucre » are read there after the deploy.

**Decisions and questions:** none new; ADR-041 has an update line.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then the read on `dev`.
