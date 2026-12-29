#### 2026-12-29 21:41 UTC · api · api/st6-brand-no-model · PR none

**Did:** A variant may have a brand and no model, and then states every attribute its category requires, as a generic one does (`kindProblem`, `services/api/src/catalog-entry-rules.ts`, asked by `createCatalogVariant` and `saveCatalogVersion`). A model without a brand is refused naming `brand`; a brand or a model with no letter or digit in it is none. After the first publication nothing changes (CAT-07). The contract's descriptions say so; two of them no longer say that a photo of the product itself bears a label (ADR-091). FQ77 and FQ158 each have a line; the plan is `docs/plans/stage-6-brand-no-model.md`.

**Why:** the founder, on 29 December at 20:21 UTC: « Yes, and clearer names » on « Let a branded product have no reference in Studio? ». Their first soap and sugar were given made-up references, which stood in their names.

**Verified:** in the session, on Postgres: `tests/src/catalog/entries.test.ts` and `publish.test.ts` (53 tests: made without a model, refused without a required attribute at creation and at a save, published, its duplicates with and without a model, a model added late refused); `services/api/src/catalog-entry-rules.test.ts` (17); the privacy matrix's rows of `createCatalogVariant` and `saveCatalogVersion` (a refused variant is now a model without its brand); the contract's and the API's own suites, types and lint. A fresh reader's eight findings are corrected or answered in the plan.

**Not verified:** nothing on `dev`; Studio still asks for a reference until the web lane's own branch.

**Decisions and questions:** none new; FQ158 is the founder's, its entry the web lane's.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot; then tell the web lane.
