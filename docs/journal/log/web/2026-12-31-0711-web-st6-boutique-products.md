#### 2026-12-31 07:11 UTC · web · web/st6-boutique-products · PR none

**Did:** W03 reads the shop's `products` in place of its `prices`, and its `categories`. Under the name, two kinds at most, then the zone; the city has its own line on the address card. A product without a price that counts says « Prix à voir en boutique »; one whose price reaches its 24th hour stays, without it. The journal records PR #593.

**Why:** The founder's « Mes boutiques », 2026-12-31, §4: « Registered products available at that branch », and the shop's kind beside its zone. The api lane's PR #594 gave the fields. Plan: `docs/plans/stage-6-web-boutiques.md`, sections 1 and 5.

**Verified:** `apps/site`: 130 unit tests, `tsc`, eslint, prettier, the copy lint; the whole browser suite on the test double. Two fresh reads, each point fixed or answered: the second moved « Seuls 100 produits sont affichés ici. » from under the first four cards to after the last. PR #593's page, picture, code and poster read on `dev`.

**Not verified:** `ci`. The page against `dev`'s own `products`, once this is deployed.

**Decisions and questions:** None new: ADR-101, and the api lane's FQ163 for what « has now » means. The app says the same words for a product without a price.

**Next:** `ci` green, its PR, the founder's approval.
