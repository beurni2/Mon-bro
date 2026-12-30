#### 2026-12-30 21:37 UTC · app · app/st6-stock-in-products · PR none

**Did:** Took « Stock de la boutique » out of Espace Pro (ADR-096; `docs/plans/stage-6-app-one-stock.md`):
- Boutique leads to Mes produits alone (`src/pro/ShopFlow.tsx`, `src/screens/Verification.tsx`, `src/screens/Branches.tsx`).
- A product's page has « Historique du stock », and reads the product again on the way back (`src/pro/ProductPageFlow.tsx`). « Compter le stock » leads to that page while the product is on sale (`src/pro/StockFlow.tsx`).
- Units promised and missing are said on the product's line and page. « Stock à régler », from Accueil, holds those products alone.
- « Ce produit est déjà dans votre boutique » in the search for a product to add, and on its page.

Records PR #580: squash-merged as `25d5ba728` at 02:47 UTC on 30 December 2026 on the founder's approval at `3146bb3`; on `main` `ci` 52665711937 and `deploy-dev` 52665711998 (`migrate`, `deploy-api`) passed; a detail recorded in the app was heard on a real phone on `dev` (« Yes I hear it », 21:04 UTC).

**Why:** The founder, 30 December 2026: « on espace pro remove the stock de la boutique since stock confirming is already on mes produits. And products already added in boutique, put ' ce produit est déjà dans votre boutique' ». A product's page has asked its price and its count since ADR-089.

**Verified:** The 32 suites nearest the changed pages pass, `screens`, `catalog`, `products`, `lab`, `pro-home`, `growing` and `server-down` among them; after the last edit, `catalog`, `products`, `lab`, `pro-home` and the 235 tests of `screens` on these pages again. The whole suite is `ci`'s. Types, lint, copy lint. The six pages it changes looked at in the session at 390 and 320 points and at 200 % text.

**Not verified:** On the emulator, on a phone and on `dev`.

**Decisions and questions:** ADR-096. Units left of a product taken off Mes produits, with nothing promised of them, aren't listed any more: said in the plan. The founder approved the drawings of the new Trouve-moi ça (21:21 UTC) and of several pieces for one buyer in a plan (21:27 UTC, « good but remove the section minimum the pieces reservees »): the next two branches.

**Next:** A fresh review, `ci` and the `app` run, the PR, the pictures, the founder's card.
