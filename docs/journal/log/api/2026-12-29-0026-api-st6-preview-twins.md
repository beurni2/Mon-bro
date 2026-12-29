#### 2026-12-29 00:26 UTC · api · api/st6-preview-twins · PR none

**Did:** the check of a variant's draft before its publication now looks for what Stage 1's catalog would refuse, an active variant with its title or any with its equivalence key, while its family isn't published yet, by the name the family's draft would give its product (`services/api/src/catalog-publish.ts` `stageOne`). It also asks already for the attributes the family's draft will require (`catalog-checks.ts` `familyKeysStated`). Before, it said both only once the family was published. `docs/plans/stage-2-catalog.md` section 3.1 says it. It also records PR #536's merge.

**Why:** Studio's coming page « Ajouter un produit » (ADR-083) publishes a family and its variant from one press: the family was published, then the variant refused. Asked by the web lane at 00:19 UTC.

**Verified:** in the session, on Postgres: `tests/src/catalog/publish.test.ts` (27, one new: the same answer before and after the family's publication, for a title taken, for the same product in another category, and for one with nothing in its way), `images.test.ts` and `catalog-search.test.ts`, and `services/api/src/catalog-checks.test.ts`; lint, types and the contract's checks. A fresh reader found five things, all corrected, the attributes among them.

**Not verified:** Studio's page itself, which is the web lane's and not on `main` yet. The check `family` still fails alike for a family not published and for a variant that states another value than its family's draft: comparing those is the page's, and the web lane is told.

**Decisions and questions:** none.

**Next:** `ci`, the pull request, the founder's card and the coordinator's go. Then the first plan on `dev`, once the founder says it's published.
