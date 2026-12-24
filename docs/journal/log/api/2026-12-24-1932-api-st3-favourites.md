#### 2026-12-24 19:32 UTC · api · api/st3-favourites · PR none

**Did:** Stage 3's slice 8 (`docs/plans/stage-3-favourites.md`): `listMyFavourites`, `saveFavourite`, `removeFavourite` (`services/api/src/favourites.ts`), over the comparison's own rule (`daily-prices.ts` `countedPacks`) and the storefront's own lines (`storefront.ts` `branchLines`). Migration 0054: `app.favourite`. Recorded the merge of PR #349.

**Why:** spec §20, §28; ux §15 (B26): a buyer finds again the packs and shops they care about, without asking or holding anything.

**Verified:** `tests/src/requests/favourites.test.ts` (each path on a fake clock, two saves at once and a removal meanwhile on real connections, a merge, a shop closed or no longer published), `tests/src/db/favourites.test.ts`, the privacy matrix with the leak scanner (26 tests); on this main, those two files with `daily-prices`, the alerts' two and the storefront's two, 81 of 81, and the matrix's own file with the scanner and the harness, 55 of 55; the rest is `ci`'s. 27 of 28 faults put in on purpose are caught; the last changes nothing anyone reads (the comparison's rule refuses an unfollowed pack by itself). Speed on 5,000 prices at 300 shops: a page of 20 of 100 favourites over 40 zones in 39 ms (p95 53), whether a pack is kept in 35, keeping one in 42. Two fresh reviews: eleven findings, each fixed with its test or answered.

**Not verified:** nothing of it on `dev` before its merge. The founder followed the Hisense 43 pouces in Studio there at 19:29 UTC; the sample prices run again once `main`'s runs at `9cbb249` are green.

**Decisions and questions:** none new. The account's row is locked on a save and a removal, beyond ADR-071's words, because a pack Studio merged may be kept under two ids.

**Next:** `ci`, the PR, its approval, the squash; then savings (`docs/plans/stage-3-savings.md`).
