#### 2026-12-27 02:01 UTC · api · api/st4-kept-sales · PR none

**Did:** what Studio's catalog changes leave of a sale (`docs/plans/stage-4-kept-sales.md`). Migration 0075: a branch still hands over what was reserved of a variant archived since, and nothing else of it; a reservation at an offer may be on the variant its product was merged into, at a published version of it. `services/api/src/reservations.ts` reserves such an offer on the line of the product kept, and every read of the reservation names the offer's own product and version (`reservation-making.ts` `offerAgreed`). `intents.ts`: a request naming a merged product no longer reads `archived`. `previewCatalogArchive` counts `reservations` (compared again when applied) and `units`, and its two older counts follow merges and a family's requests; `previewVariantMerge` counts `registrations_doubled`, `registrations_ended`, `open_requests` and `open_offers`. ADR-078 and ADR-079 marked approved, and PR #441's merge recorded.

**Why:** cat §2.3 and §5.3 keep accepted commitments through an archive, and a merge keeps a mapping (cat §11.1). Stage 6's paid purchases are reservations and rest on the same rules, so the founder asked for it before that stage.

**Verified:** 182 counter tests, 349 of the catalog and the stock, 514 of the database's; 2 353 contract tests; the unit tests of the API, the domain, `tools/ops` and Studio; types, lint and copy; the leak scanner's own tests. Ten operations' rows of the privacy matrix, played alone, answer as `main`'s code does; the whole matrix is `ci`'s. A fresh reviewer fed the server's answers after a merge to the app's own reservation code: accepted.

**Not verified:** on `dev`: an archive or a merge there can't be undone, and waits for the founder.

**Decisions and questions:** FQ78's default completed: reserved units of an archived variant are still handed over, while the shop has them. A unit already declared missing can't be declared found again once its product is archived. An archive's count of offers leaves out an alternative on another request that ends with it.

**Next:** its pull request and the founder's card; then an offer's photos in small sizes.
