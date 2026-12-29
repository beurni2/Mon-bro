#### 2026-12-29 00:06 UTC · web · web/st6-add-product · PR none

**Did:** « Ajouter un produit » is one page (`apps/studio/app/(studio)/catalogue/produits/nouveau/`, ADR-083): what it is, the product, its photo, then one press that creates, photographs and publishes the general product when it's new, then the product, or keeps both as drafts. `src/new-product.ts` says what's missing and writes the name; `steps.ts` `add` sends the commands. The pages `nouvelle-famille` and `nouvelle-variante`, and their files, are gone; their tests' cases moved to `e2e/add-product.spec.ts`. The editor's form, `src/entry-rebase.ts` and `src/phrase.ts` have their own files, and the package declares `sideEffects`, for lighter pages. Recorded the merge of PR #543 (`c88ffeb97`, 00:00 UTC, at `54ae15979`, on the founder's card of 23:56 on 2026-12-28; its `ci` 52410886796).

**Why:** the founder, on 2026-12-28 at 20:40 UTC: adding a product is « all confusing and not straightforward simple »; then « Build this » at 21:23 on the pictures of this page. Cat §2.1, §3.2 and §4.1 say what a product needs before it's public.

**Verified:** in `apps/studio`, `tsc` and `eslint` clean, `vitest` 1,725 passed; copy lint, `format:check` and the three guards clean. In the browser, against the mock: every spec passed before the last two reviews' corrections; since them `add-product` (11), `resend` (101), `proposal-editor`, `geography`, `entries`, `submissions` and `whole` (92, each page's weight included). On this machine, against the real API, its worker, storage and Postgres: a product with a new general product and its photo published in 5.5 s; one in a 25 kg bag, without a brand; one whose twin exists, where both stayed drafts. Three fresh reads (section 4 of `docs/journal/web.md`).

**Not verified:** on `dev`, where a publication can't be undone: the founder's own first product will be the look there. A draft's displayed name taken elsewhere in the catalog, while its general product isn't published: the API's preview doesn't say it (`docs/plans/studio-photos-and-search.md`, section 3), asked of the api lane.

**Decisions and questions:** ADR-083. No new question for the founder.

**Next:** `ci` and `web` green, the PR opened, the founder's approval at its head, the squash.
