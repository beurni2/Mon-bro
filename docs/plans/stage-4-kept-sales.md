# What a catalog change leaves of a sale (`api/st4-kept-sales`)

Written on 27 December 2026 by the api thread. Studio changes the catalog while shops and buyers are in the middle of a sale. This slice says what each change leaves of an offer, a reservation and a request, makes both sides read it alike, and counts it for Studio before the change. The founder asked for it before Stage 6: a Plan d'offre's paid purchases will rest on the same rules.

## 1. The rule

Sources: cat §2.3 (an archive "prevents new activity" and keeps every reference), cat §5.3 (accepted commitments are never erased), cat §11.1 (a merge keeps a mapping and rechecks), T22, T27, T64, T65, T72; FQ78.

| Studio's change | A reservation held | An open offer | An open request naming the product |
|---|---|---|---|
| **A new version published** | Stays, with the version it kept | Stays, with the version it kept | Stays |
| **Archived** | Stays at its terms: handed over with its code while the shop has the unit, cancelled by its buyer, or expired at its deadline | Ends: withdrawn for the buyer, ended for the shop, and nobody can reserve it | Stays, reads `archived`, reaches no shop |
| **Merged into another** | There's none: the merge is refused while a unit is reserved (`UNITS_COMMITTED`) | Stays at its terms, product included, open for both sides, and can be reserved; it ends for both where the merge removes its registration, or where the product kept doesn't answer its request | Goes on as the one kept's: not `archived`, and the shops that sell the one kept can answer it |

- **At the counter, after an archive.** The handover is the one movement a branch still makes of an archived variant (migration 0075, `app.stock_move_of_active`). The units nobody had reserved stay counted and can't move, as FQ78's default says. So a unit the shop had already declared missing can't be declared found again: that reservation is cancelled by its buyer or lapses, as before.
- **An offer made for a product merged since.** The buyer keeps what they read (T72): the review, the reservation, the purchase, the receipt and a case all name the offer's own product, at the offer's version, price, quantity, fees and warranty (`reservation-making.ts`, `offerAgreed`). The shop's units and its registration moved to the product kept, so the unit is held on that line: `app.reservation.variant_id` names it, at its latest published version, for the ledger, the locks and the counts alone.
- **A merge that commits while a reservation waits for it** answers OFFER_STALE, and the server takes the next try; the app asks to open the offer again first. It takes a merge committed within the instant the reservation waits. Locking the product kept at that point would take a variant out of T24's order.
- **`IntentProduct.archived`** is false for a variant merged into one still published. The predicate already followed the merge (`app.matching_registrations`); only the word was wrong.

## 2. What Studio counts first

`previewCatalogArchive` answers two more counts and corrects two, `previewVariantMerge` answers four more. Counts only: no buyer, request, offer or shop is named (T8).

| Preview | Count | What it is |
|---|---|---|
| Archive | `reservations` | Reservations of it held now (a case's hold included), which stay. Compared again when it's applied: one made or ended since answers PREVIEW_STALE |
| Archive | `units` | Units on hand at every branch. Shown, not compared: sales move them all day |
| Archive | `open_requests` | As before, and now those naming a variant merged into it too |
| Archive | `open_offers` | The offers that end: those that sell it, as before, and now every other on a request that names it, so a family's archive counts them too. Not counted: an alternative on another request whose shop answered it only through this product |
| Merge | `registrations_doubled` | Registrations it removes because their branch registered the product kept already |
| Merge | `registrations_ended` | Registrations it removes because the product kept isn't sold in their condition: their branch stops selling the product |
| Merge | `open_requests`, `open_offers` | What names the duplicate. Shown, not compared: neither makes it another merge |

The new fields are optional in the contract until Studio reads them; the server always sends them.

## 3. Tests

- `tests/src/counter/catalog-changes.test.ts`: section 1's table, one row at a time, through the API: a product archived between its reservation and its handover (receipt, review, another buyer's cancellation, the shop's other movements refused); an offer whose product was merged once, then twice, then archived; one merged between its review and its reservation, then in a case and cancelled; one whose registration the merge removes, and one whose request the product kept doesn't answer; a merge racing a reservation; the counts of both previews.
- `tests/src/db/reservations.test.ts`: a merged offer's reservation is on the product kept, at a published version of it, and on nothing else.
- `tests/src/counter/price-reservations.test.ts`: the same handover for a price of the day and a private answer.
- `tests/src/db/stock.test.ts`: the database refuses every other movement of an archived variant, and all of a merged one's.

## 4. For the other lanes

- **Web:** both check pages can show the counts of section 2, and say what each change ends and what it leaves. Nothing breaks meanwhile.
- **App:** nothing to change. An offer, its review and its reservation name one product, the offer's, whatever Studio merges meanwhile, as `answersTerms` (`apps/mobile/src/api/reservations.ts`) asks; « Ce produit n'est plus proposé » shows only when it's true.
- **Stage 6:** a plan's purchase is a reservation (ADR-078), so an archive leaves it to be handed over. What an archive does to a plan that is still open is for slice 4b's plan to say, before a shop can publish one: `docs/plans/stage-6-api.md` gains it with that slice.
