# Stage 2, after slice 6: the purchase's product on the counter's board (`api/st2-purchase-product`)

A small change to slice 6's counter (`docs/plans/stage-2-handover.md`), asked by the app lane on 2026-12-18 at 01:35 UTC for its slice 8b (`app/st2-counter`, PR #196): Espace Pro's Retraits board (M16, handoff 3's F30), read from `listBranchPurchases`. The same change PR #184 made to the buyer's list (`docs/plans/stage-2-reservation-product.md`). Sources: ux M16, M17; spec §14; T9, T13, T71, T72.

## 1. Why

Handoff 3's F30 draws each purchase's card on the board with its product's attributes and condition (« Taille M · quantité 1 ») and the catalog photo, labelled. `BranchPurchaseSummary` carries the title and the quantity but neither the variant's attributes nor the condition, so the app would have to read each purchase whole (`getBranchPurchase`) to draw its board. `BranchPurchase` already carries `product` (the contract's `OfferProduct`: the variant at the catalog version reserved, with its attributes and approved image, its condition and whether it's an alternative).

## 2. What changes

- **`packages/contracts/src/schemas/counter.ts` `BranchPurchaseSummary`:** a required `product: OfferProduct`, after `title`, the same object `BranchPurchase.product` is; `title` stays. Each item grows by its variant's card (the example's is 1.1 KB, about 1.5 KB with an image's four squares), so a page of 100, the size PR #196's board reads (`apps/mobile/src/api/purchases.ts` there), is about 150 KB when every variant has an image; the app lane may read smaller pages. Required, since every answer carries it: nothing in `apps/mobile` or `apps/studio` builds a typed `BranchPurchaseSummary` on `main`; the app lane's PR #196 guards the summary without `product` (`isBranchPurchaseSummary`, which accepts new fields) and adds its guard in a follow-up branch.
- **`services/api/src/purchases.ts` `branchSummaryOf(row, deps)`:** `product` from `productOf`, the function `BranchPurchase` is built with, so the two can't differ; `listBranchPurchases` passes `deps` for the image's squares' public addresses (`catalogImageOf`, ADR-046).
- **The projections:** `BranchPurchaseSummary` names `product:OfferProduct` in `services/api/src/authz/projections.ts` (`branch`) and in the leak scanner's copy (`tests/src/privacy/scanner.ts`), whose `SIGNED_URL_AT` gains the squares' place in `listBranchPurchases`. Nothing private: a catalog variant's public card (T71's approved image), the condition and `alternative`, which the branch's own purchase already shows at the counter (T13 untouched: no code, no buyer's name or phone, no budget).
- The contract's example (`packages/contracts/src/fixtures/counter.ts`, `listBranchPurchases` `ready`), its pinned field list (`packages/contracts/src/contract.test.ts`) and `openapi.json`.
- Nothing changes for the buyer: `Purchase` and `PurchaseSummary` are untouched.

## 3. Tests first

- `tests/src/counter/purchases.test.ts` "the counter reads the branch's by M16's views and order, or by the reference the buyer shows, each with its product as the purchase reads it (T72); never a code or the buyer": the summary's fields in the contract's order, `product` after `title`; for each listed purchase, cancelled and collected ones too, its `product` equal to `getBranchPurchase`'s and its `title` the variant's; the `reference` filter's item the same product; the variant's next version published after the purchases (its number and title checked), the board reading the same products and titles as before; then a purchase made after it, the board's five rows each equal to its own `getBranchPurchase`, the new one at the new version and title, the four others at the version they reserved (T72). It failed first on the missing key; a planted fault giving every row one purchase's product fails it.
- The privacy matrix's `listBranchPurchases` row, through the scanner's whitelist: field names only, since the world's reserved variant has no image, so the squares' place is declared but not exercised (the follow-up from PR #184: an image on the world's reserved variant; the other reads that carry an `OfferProduct` would then declare theirs too: `listBranchReservations`, `getBranchPurchase`, `redeemPurchase` and `getPurchase` (each `product` and `receipt.product`), `previewReservation`, `createReservation` and `cancelReservation`).
- `apps/mobile/tests/api-shapes.test.ts`, the app lane's guards against the contract's examples, still passes; it has no `listBranchPurchases` guard on this base. PR #196's guard (`isBranchPurchaseSummary` in its `apps/mobile/src/api/shapes.ts`) takes fields it doesn't name, so it reads the new example.

## 4. Order of commits

1. This plan, the change and its test; the record of PR #195's merge.
2. A fresh review's fixes, if any; the PR's number.
