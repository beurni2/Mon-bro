#### 2026-12-31 07:23 UTC · api · api/st6-boutiques-news · PR none

**Did:** `listMyShopNews` (`services/api/src/shop-news.ts`), out of the operations planned: the news of the shops the buyer follows as it's read, over fourteen days, the latest first; one line for a product, its latest news; three of a kind for a shop and a day, the last with how many more. A price lowered (`priceDrops`): under the one just before it, and under the lowest amount the shop's price counted six hours at or under in the thirty days before, if it also counted six hours there or above; never under an amount a check of Studio's found untrue; one of more than half isn't said. A new product (`firsts`), dated from the first word that the shop has it, merged products included. One back after six hours without it (`comebacks`), while the shop's page has it. A plan as « Bons plans » says it now. Migration `0111`: `available_at`, `out_since`, `back_at` on the shop's list, written by a trigger, and an index of the prices said « Indisponible ». Also recorded: PR #594's merge.

**Why:** the founder's « automatic » Actualités, which shops never write, with a former price that « must come from a genuine stored price record ». Worked out as it's read, a news can't disagree with the shop's page, nor outlive its price.

**Verified:** in the session, on Postgres: `shop-news` (22), `branch-products` and `upgrade` (0111 on rows made before it), and their neighbours: the shops, Favoris, a shop's product page, the storefront, the price checks; the contract's 2 738; the whole privacy matrix and leak scanner. Forty shops of 120 products each, every price just lowered after thirty confirmations: 1.3 s. A fresh reader, three times.

**Not verified:** nothing on `dev`; the read's speed there (Stage 8). A price given while the shop's list said out dates the product from that price once it's there: what the list said that day isn't kept.

**Decisions and questions:** ADR-099 and FQ163, their rules made exact. Price drops of more than half wait for Studio's page, in the last slice.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot. Then `api/st6-boutiques-audience` (`0112`).
