#### 2026-12-24 06:47 UTC · api · api/st3-followed-packs · PR none

**Did:** Stage 3's slice 3 (`docs/plans/stage-3-followed-packs.md`): migration 0049 (`app.daily_pack`, its changes and stop previews, `variant_merge_preview.source_daily_pack`, `catalog_suggestion.feature`); `followDailyPack`, `previewDailyPackStop` and `stopDailyPack` (`services/api/src/daily-packs.ts`), what a variant lacks to be followed (`daily-pack-rules.ts`); an archive and a merge end it (`catalog-publish.ts`, `studio-merge.ts`); `daily_pack` on Studio's entries, list filter and previews; `feature` on a buyer's suggestion. T24's list names the followed pack. Recorded the merge of PR #333 and the AI's second reading of the 750 sentences (`docs/plans/stage-2a-pack-sizes.md` section 7).

**Why:** cat §9.3 leaves to Studio which exact packs Le Prix du Jour compares, and every later slice of it rests on that. The app lane asked for the suggestion's feature.

**Verified:** `tests/src/catalog/daily-packs.test.ts` 15, `tests/src/db/daily-packs.test.ts` 4, `services/api/src/daily-pack-rules.test.ts`, the suites it touches and the whole privacy matrix; on `main`'s tree: the contract's 1,827, the API's unit suite 608, the catalog's and the database's 353, Studio's 1,175 and the site's 58. Three fresh reviews (the slice, privacy, locks); each finding fixed. The locks behind the two new race tests were weakened one at a time, and a test failed each time.

**Not verified:** Nothing is followed on `dev`: that's the founder's to do in Studio, once the web lane's page is there.

**Decisions and questions:** No new question. FQ108's default stands: only a product sold new is compared.

**Next:** `ci`, the PR, the founder's card, the squash; then `api/st3-confirm-prices` (the shop's price list, migration 0050).
