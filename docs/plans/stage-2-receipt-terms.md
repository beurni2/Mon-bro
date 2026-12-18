# Stage 2, after slice 6: the warranty and the fees on the receipt (`api/st2-receipt-terms`)

A small change to slice 6's handover (`docs/plans/stage-2-handover.md`), asked by the app lane on 2026-12-18 at 07:30 UTC, through the coordinator, for B24's receipt (handoff 3's F49: « Garantie · 6 mois » and « Frais »). The second change of this kind after PR #198 (`docs/plans/stage-2-purchase-product.md`). Sources: ux B24, M17; spec §5, §14; T9, T72.

## 1. Why

F49 draws two rows the contract's `Receipt` lacks: the warranty the shop offered, and the fees in the total. Both are terms of the offer's version the buyer reserved (spec §5: an offer's fees and warranty; spec §14: the receipt is immutable; the data model keeps "price/terms snapshots" with a reservation). `app.reservation` keeps the version's fees (migration 0027, its `fees` column and its total's check), and points at the version itself (`offer_id`, `offer_version`, a foreign key to `app.offer_version`, which never changes: 0025's `offer_version_kept`), which keeps `warranty_months`. So the receipt can name both as reserved without a migration. Fees aren't zero in Stage 2: an offer may carry mandatory fees (« Livraison », « Installation »), already in `total_xof`.

## 2. What changes

- **`packages/contracts/src/schemas/counter.ts` `Receipt`:** two required fields after `branch`: `warranty_months` (an integer, 0 for none) and `fees` (`OfferFee[]`, empty for none), each "of the offer's version reserved". Required, since every Stage 2 purchase comes from an offer; nothing outside the contract builds a typed `Receipt` (the app lane's `isReceipt` reads unknown values and takes fields it doesn't name; its fake API's untyped receipts lack both, which the app lane updates with its F49 branch).
- **`services/api/src/purchases.ts`:** `purchaseRows` reads the reservation's `fees` and its offer version's `warranty_months` (a left join on `app.offer_version` by the reservation's `offer_id` and `offer_version`, so a later source of reservations without an offer version can never lose its purchases to the join: `receiptOf` refuses to build a receipt without one, loudly); `receiptOf` puts them on the receipt. Every receipt read (the buyer's `getPurchase`, the counter's `getBranchPurchase`, `redeemPurchase`'s answer) comes through it. A replay of a `redeemPurchase` key answered before this change returns the answer stored then, byte for byte, without the two fields (`command.ts`; receipts are kept, 0005): only `dev` holds such answers, so it's a known `dev`-only limit, and adding a required field to an answer kept for replays is a question to settle before the pilot (T59's compatible additions).
- **The projections:** `Receipt` names `warranty_months` and `fees:OfferFee[]` for the buyer (`self`) and the branch (`branch`) in `services/api/src/authz/projections.ts`, and the scanner's copy (`tests/src/privacy/scanner.ts`) the same; the `branch` audience gains `OfferFee` (`label`, `amount_xof`). That is new to a cashier, who reads the counter (`confirm_pickups`) but never the offer (`answer_requests`, the `lead` audience), and already reads the total: the shop's own terms on its own sale. The buyer reads both already, on the offer and the reservation. No code, no buyer, no budget (T8, T13).
- The contract's example (`packages/contracts/src/fixtures/counter.ts` `receipt`: the example offer's 12 months and « Installation » 5 000 F CFA), its pinned fields (`packages/contracts/src/contract.test.ts`: `Receipt`, and `OfferFee` in the branch's purchase), and `openapi.json`.

## 3. Tests first

- `tests/src/counter/purchases.test.ts` "hands over once: …": the receipt's fields in the contract's order, with the offer's 12 months and its « Livraison » fee.
- The same file, "keeps on the receipt the warranty and the fees of the offer's version reserved, as the buyer and the counter read it (F49; spec §14; T72)": an offer revised before the reservation (6 months instead of 12, an « Installation » fee added), reserved at its second version and handed over; the receipt names the second version's terms, and the buyer's `getPurchase` and the counter's `getBranchPurchase` read the same receipt. Both failed first on the missing keys; a planted fault reading the offer's first version fails the second.
- The privacy matrix's purchase rows, through the scanner's whitelists: field names only, since every offer and reservation in the privacy world has no fees (`tests/src/privacy/world.ts`), a gap older than this change; a follow-up plants fees with a sentinel label on the world's offers, reservations and handed-over purchase; `packages/contracts`' projection rules (the branch's counter answers only through their own fields); `apps/mobile/tests/api-shapes.test.ts`, the app lane's guards against the examples.

## 4. Order of commits

1. This plan, the change and its tests; the record of PR #198's merge.
2. A fresh review's fixes, if any; the PR's number.
