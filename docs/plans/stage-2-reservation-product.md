# Stage 2, after slice 5: the reserved product in the buyer's list (`api/st2-reservation-product`)

A small change to slice 5's reservations (`docs/plans/stage-2-reservations.md`), promised to the app lane on 2026-12-17 at 05:12 UTC for its slice 7b (`app/st2-my-reservations`): Moi's Mes réservations (handoff 3's F38) and Accueil's « Ton retrait du jour » (F01), both read from `listMyReservations`. Sources: ux B04, B22; spec §14; T9, T13, T72.

## 1. Why

Handoff 3's F38 and F01 draw each reservation's card with the catalog photo, labelled, and its condition (« Neuf · quantité 1 »). `ReservationSummary` carries the title and the quantity but not the condition or the photo, so the app would have to read each reservation whole to draw its list. `Reservation` already carries `product` (the contract's `OfferProduct`: the variant at the catalog version reserved, with its approved image, its condition and whether it's an alternative).

## 2. What changes

- **`packages/contracts/src/schemas/counter.ts` `ReservationSummary`:** a required `product: OfferProduct`, after `title`, the same object `Reservation.product` is; `title` stays (the app keeps it for Home offline). Each item grows by its variant's card (about 1.5 to 2 KB with an image's four squares), so a page of 100 is about 200 KB: the app's Home reads the reserved ones with a small `limit`. Required, since every answer carries it: nothing in `apps/mobile` or `apps/studio` builds a `ReservationSummary` on `main` (the app lane's slice 7b adds it to its typed fixtures once it merges `main`).
- **`services/api/src/reservations.ts` `summaryOf(row, deps)`:** `product` from `productOf`, the function `termsOf` uses for `Reservation`, so the two can't differ; `listMyReservations` passes `deps`.
- **The projections:** `ReservationSummary` names `product:OfferProduct` in `services/api/src/authz/projections.ts` (`self`) and in the leak scanner's copy (`tests/src/privacy/scanner.ts`), whose `SIGNED_URL_AT` gains the squares' place in `getReservation` and `listMyReservations`. Nothing private: a catalog variant's public card (T71's approved image), the condition and `alternative`, which the buyer's own reservation already shows (T13 untouched: no code, no budget).
- The contract's example (`packages/contracts/src/fixtures/counter.ts`, `listMyReservations` `due`) and `openapi.json`.
- Nothing changes for a branch: `BranchReservation` already carries `product`.

## 3. Tests first

- `tests/src/counter/reservations.test.ts` "lists the buyer's reservations: …; each with its product as the reservation reads it": the summary's fields in the contract's order, `product` after `title`; two variants at two shops, so each row must carry its own; for each listed reservation, a cancelled one too, its `product` equal to `getReservation`'s and its `title` the variant's; a variant's next version published after its reservation, the list still reading the version reserved (T72); the cursor's second page the same product.
- The privacy matrix's `listMyReservations` row, through the scanner's whitelist: field names only, since the world's catalog variant has no image, so the squares' place is declared but not exercised (a follow-up: an image on the world's reserved variant).
- `apps/mobile/tests/api-shapes.test.ts`, the app lane's guards against the contract's examples, still passes.

## 4. Order of commits

1. This plan, the change and its test.
2. A fresh review's fixes, if any; the PR's number.
