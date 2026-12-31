#### 2026-12-31 18:16 UTC · app · app/st6-simple-boutique · PR none

**Did:** once a shop is approved, its Boutique tab is « Ma boutique »: a line for each thing to do with the right to it, one filled button, « Ajouter un produit », and a decision of Mon Bro's only where something is missing (`apps/mobile/src/screens/ShopMenu.tsx`, `src/pro/ShopFlow.tsx`). Whoever works there has the same page; M03 / Rôle actif is retired, and changing shop lands on that shop's Boutique. « Ajouter un produit » opens the catalogue's search at once, the keyboard up, Mes produits under it (`src/pro/ProductsFlow.tsx`, `src/screens/MyProducts.tsx`); the guidance serves what's said to the microphone. ADR-103, the inventory's rows. PR #603 merged as `7e0a7f011` at 11:15 UTC with the coordinator's go, within the hours the founder gave at 08:57; on `main`, `ci` 52954721797, `migrate` and `deploy-api` of `deploy-dev` 52954721818 passed, and the founder has the link (`app-preview` 52954737945).

**Why:** the founder, on 31 December 2026 at 17:42 UTC, under a picture of that tab: « This screen is is confusing and too much, and also when adding once I tap add a product open the catalog directly with the recherche ». The tab stayed on the page of the verification long after it; adding a product took one page more and began on a search without a product.

**Verified:** Every suite that touches the changed pages passes: 28 suites, the last seven together with 331 tests. Types, ESLint, Prettier and the copy lint pass. Each of twelve parts of the change taken out in turn failed a test of seven suites (`tests/pro`, `pro-guide`, `products`, `storefront`, `staff`, `address-check`, `audience`). The new states looked at in the session at 390 and 320 points and at 200 % text. The founder was shown pictures of both pages at 17:55 UTC, without an answer yet.

**Not verified:** on a phone: the keyboard as the search opens. The emulator's pictures, to come with this push. A fresh review, to come.

**Decisions and questions:** ADR-103. FQ167 was kept for this branch and isn't used: the founder's words decide.

**Next:** a fresh review, its fixes, `ci` and the `app` run, the PR, its pictures read against `app/st6-refused-line/ed29c89/app/`, the founder's card.
