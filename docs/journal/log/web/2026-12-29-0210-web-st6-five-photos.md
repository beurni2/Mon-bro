#### 2026-12-29 02:10 UTC · web · web/st6-five-photos · PR none

**Did:** A product takes one to five photos in Studio, the first its main one (S02; ADR-084; `docs/plans/studio-photos-and-search.md`, section 4). One list, `apps/studio/app/(studio)/catalogue/photo-list.tsx`, on « Modifier les photos » and « Ajouter un produit »: several files at once, photos already approved, their order, what's taken off. One press (`produits/[id]/photo/steps.ts` `place`) approves the new ones, saves the whole list (`image_ids`) and publishes it when photos are all that changes. The product's page shows the main one and the others small; each is withdrawn by its own link; the checks before a publication say when a draft names a withdrawn photo. The words of Réglages › Fonctions have a file of their own (`strings/studio.switches.json`), to keep every page under its weight. Codes leave the sentences they were still in. Recorded PR #544: merged on 2026-12-29 at 00:41 UTC as `002be9d9d` at `4a060e2c4`; on `main`, `ci` 52418879129 and `deploy-dev` 52418878550 green.

**Why:** The founder, 2026-12-29 00:41 UTC: "also make it be a product can take 1-5 photos".

**Verified:** Studio's 1,737 unit tests, `tsc`, eslint, prettier, the copy lint; its 1,059 browser tests (the last run found one address to correct in a test, and one test that pressed before the page was ready: both files run again); two fresh reads, sixteen findings then five. On this machine, against the real API of `api/st6-product-photos` at `f5d0b9a22`, its worker and Postgres: a product added with three photos, an order changed, a photo taken off, five in all, the main one withdrawn while a draft named it, a general product's only photo withdrawn.

**Not verified:** `ci`: the contract (PR #547, on `main` as `a5124c1d2` since a few minutes) comes with the next merge of `main`. Nothing was approved or published on `dev`: it can't be undone, so the first is the founder's.

**Decisions and questions:** None of its own; ADR-084 is the api lane's. One finding is left with its reason: after a refused publication, putting the list back publishes a version that says the same as the one before.

**Next:** `main` merged in, `ci` green, this branch's PR, the founder's approval at its head.
