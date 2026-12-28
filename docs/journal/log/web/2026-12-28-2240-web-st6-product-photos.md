#### 2026-12-28 22:40 UTC · web · web/st6-product-photos · PR none

**Did:** A product's photo is added, changed and withdrawn on the product's own page in Studio, and « Photothèque » is gone with its pages (ADR-082; `docs/plans/studio-photos-and-search.md`, section 2). The product's page shows the photo buyers see in a square of 160 points at every width, and the one its draft holds, small, under it. One page takes a file or an approved photo and puts it on the product with one press: sent, checked, approved with what T71 asks, waited for until its public sizes are made, saved, and published when it's all that changes (`catalogue/produits/[id]/photo/`). « Retirer » is the withdrawal of cat §4.3. Recorded the merge of PR #537 (`e27b39be6`, 22:13 UTC, on the founder's card of 22:12 UTC; `ci`, `web` and `deploy-dev` green on `main`).

**Why:** The founder, 2026-12-28 at 20:11 UTC: remove « Photothèque », change a product's photos on the product, and don't let a photo take the whole screen.

**Verified:** Typecheck, ESLint, Prettier; 1,702 unit tests; copy lint; Studio's browser tests of the photos, the products, the editors, the live searches and every page whole (1280, 390, 320, and 390 at 200%); the screenshots read at each width. Two fresh reads, their points fixed, or answered in the PR table.

**Not verified:** The whole browser suite on this head, which `ci` runs. A photo put on a product on `dev`: it can't be undone, so it waits for the founder.

**Decisions and questions:** ADR-082.

**Next:** `ci` green, the pull request, the founder's card; then adding a product on one page.
