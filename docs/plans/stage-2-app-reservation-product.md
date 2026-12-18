# Stage 2, app lane: the reserved product on the buyer's reservation cards (`app/st2-reservation-product`)

A follow-up to slice 7b (`app/st2-my-reservations`, PR #182), on the api lane's PR #184 (`2c6c5d8`), which adds a required `product` to `ReservationSummary`: the same `OfferProduct` that `Reservation` carries (the variant at the catalog version reserved, its approved image, its condition, whether it's an alternative). Sources: ux B04, B22 (handoff 3's part 1 F01 and F38); spec §14; T9, T13, T52, T71; ADR-046; FQ19, FQ56.

## 1. Why

F38 (B22 / Mes réservations) and F01 (B04 / Retrait du jour) draw each reservation's card with the catalog photo, labelled, and « Neuf · quantité 1 ». Slice 7b built them without either, since the list carried neither (their inventory rows' difference), and read « Quantité 1 ».

## 2. What changes

- **`apps/mobile/src/api/shapes.ts` `isReservationSummary`:** `product` required, by the guard `Reservation` already uses (`isReservedProduct`).
- **`src/api/reservations.ts` `OwnReservation`, `ownReservation`:** each kept reservation gains `photo` (the variant's id, title and approved image, by `buyerVariant`'s image: kind, alternative text and two public derivatives) and `condition`. Nothing else of the variant's card is kept: no attributes, pack, family, catalog version or `alternative` (F38 draws none).
- **The photo's address on the phone:** a catalog image's derivatives are public (ADR-046's versioned URLs, never signed), so the list keeps them, as Mes produits already does (`src/api/products.ts` `ownImage`). The api lane's relay of 07:45 UTC on 2026-12-17 suggested keeping no URL in the saved list; nothing private is in one (the title it shows is kept already), and without it the cards restored at launch would show the placeholder until the list is read again. Noted in the PR.
- **`src/api/cache.ts` `BUSTER` "6":** a list saved before has no product, so a saved cache of the older shape is dropped at launch and read again (as "4" and "5" were).
- **`src/requests/reservationWords.ts` `reservationCardOf`:** `line` (« Neuf · quantité 1 », `matchWords.ts` `productLine`, as B22's head) in place of `quantity`, also in the card's spoken words; `photo`.
- **`src/screens/MyReservations.tsx` `ReservationCard`:** the badge on its row, then the photo beside the title, branch and line (`Find.tsx` `EntryPhoto`, small), under them when the text is large (wide), as F38, F01 and B22's head draw it; silent for a screen reader, since the card's words name the product.
- **`src/screens/Find.tsx` `EntryPhoto`:** a photo that can't be loaded (offline from the copy kept, or since Studio withdrew the image and its derivatives went, ADR-046) shows the labelled placeholder, never an empty box; B09's cards, B22's head and B05 gain it too.
- **B23 from the kept list (once PR #191 is on `main`):** `src/requests/pickupWords.ts` `productOf` draws a kept reservation's photo and « Neuf · quantité 1 » too (F48 opened offline, or a failed read online), where it drew the title and « Quantité 1 » alone; `PickupProduct.photo` is always there.
- **Fixtures:** `fixtures/lab.ts` `labMyReservations` (no image: the labelled placeholder, FQ56), `tests/fake-api.ts` `summaryOfReservation` (the reservation's product).
- **Not changed:** Accueil reads the same list (limit 100). Each item grows by its variant's card (about 2 KB with an image, by the api lane's plan); a pilot buyer's list is short, and Home never waits for it (slice 7b). A smaller read for Home (`state=reserved`, a small `limit`) stays a follow-up if lists grow.

## 3. Tests

- `tests/reservation-words.test.ts`: the card's line « Neuf · quantité 1 » and « D’occasion · quantité 2 », in its spoken words; its photo.
- `tests/my-reservations.test.tsx`: F38's card with « Neuf · quantité 1 » and the labelled placeholder, silent for a screen reader; a variant with an approved image drawn with its kind's label; the saved copy keeps the condition, the variant's id and the image's public derivatives and alternative text, never the image's id or the variant card's other fields the answer carries (`pack`, `generic`, `model`, `brand`, the attributes' `on_card`), the catalog version or `alternative`; a photo that fails to load shows the labelled placeholder.
- `tests/api-cache.test.ts`: a cache saved in BUSTER "5"'s shape is dropped.
- `tests/api-shapes.test.ts`: the guard against the contract's examples (`listMyReservations`), `product` required, a product with an unknown condition or no variant refused.

## 4. Inventory states to snapshot

`B04-retrait-du-jour`, `B22-mes-reservations`, `B22-mes-reservations-historique`, `B22-mes-reservations-hors-ligne`: at 390 and 320 points and at 200 %, beside F01 and F38.
