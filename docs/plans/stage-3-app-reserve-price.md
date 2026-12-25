# Stage 3, slice 7: reserving at a price of the day (B11, B12, B22; A01)

Branch `app/st3-reserve-price`, from `main` once slice 6 (`app/st3-answer-price`) and the api lane's contract, part 3 (`api/st3-contract-reserve`), are on it. The plan of the stage: `docs/plans/stage-3-app.md`, section 4, row 7.

**Sources:** ux §06, §08 (B11, B12, B22); spec §6, §14, §28; T1, T2, T7, T9, T11, T14, T18, T19, T23, T24, T27, T48, T51, T52, T54, T65, T66; A01, A05; FQ47, FQ110, FQ111, FQ115; ADR-067, ADR-072. Frames: handoff 6's F03 and F06; handoff 3's F37, F40, F42; handoff 4's part 5 F03. No frame draws B22 at a day's price: it's F37 with B06's quantity field.

## What a buyer sees

- **On a shop's line** (B11): « Réserver » where the server says one can be reserved now, « Voir la boutique » everywhere else, the same outlined button either way, so the look recommends nobody (D8's sibling in the check, point 10). The shop's page stays one touch away, on the review.
- **On a private answer** (B12): « Réserver » filled, « Voir la boutique » under it in words, as F06 draws them.
- **The review** (B22): the product, « Quantité » (1 to 5), « À payer au retrait », the unit price only when more than one is wanted, the shop with its address and hours, the deadline, « Réserver ». No warranty and no fee: a day's price says neither.
- **A shop outside Mes zones,** from a zone added to this comparison: « Retrait à Patte d'Oie, en dehors de tes zones. » under its address, then « Je peux retirer l'article à Patte d'Oie. » to tick before « Réserver » (T18; ux §23's words). For this reservation alone.
- **The price changed since:** the old total beside the new, and the box to tick (F40; T27). Confirmed again at the same amount: nothing to check, nothing said.
- **The price ended, was withdrawn, or its last unit went:** « Ce prix n'est plus disponible. », and « Revenir aux prix ».
- **Fewer units than asked:** « Il n'en reste que 2. » under the quantity, which the buyer lowers. None left: « Il n'en reste plus à réserver. »
- **Already reserved there:** « Tu as déjà réservé ce produit dans cette boutique. », and « Voir mes réservations » (FQ115).
- **Five held already** at such prices, across every shop (`RESERVATION_LIMIT`, FQ117): « Tu as trop de réservations en cours dans Le Prix du Jour. Retire un achat ou annule une réservation pour continuer. », and « Voir mes réservations ». The number isn't said: it's the server's.
- **Offline:** « Hors connexion. Tu pourras réserver quand la connexion reviendra. », and « Réserver » held (T52). The review of an offer says it too.
- **Reserved:** the reservation opens in the review's place, and the prices close with it. A buyer who left before the answer came stays where they are: the reservation is in « Mes réservations », and that review opens it if they come back meanwhile.
- **A guest** signs in and comes back to that review, at that shop, with the zones they were comparing (T19).

## How it's built

- `src/api/reservations.ts`: what's reserved is a source: an offer, a day's price or a private answer, each at the version read. The branch, the variant, the quantity and the total of the server's answer are checked against what was sent and shown.
- `src/requests/useReserving.ts`: « Réserver » itself, taken out of `src/requests/ReserveFlow.tsx`, so that B22 at an offer and at a price share it. The try is kept in memory from the press, by what's reserved: one key until the server has answered, whatever happens to the page meanwhile, and a lost answer sent again as it was (T54). Nothing of it is written back once the session has ended (T14).
- `src/daily/seen.ts`: what the price cost when « Réserver » was pressed, in memory, for « Ancien total » (T27). Never in the review's address: a link can't make up an old price.
- `src/daily/ReservePriceFlow.tsx`: the review at a price. The price is read again when the page opens, never taken from the page before (T27), and leaves at its last instant by the server's clock (T2). `previewReservation` judges one unit, then the quantity wanted; the total shown is price × quantity, which the server confirms before « Réserver » opens.
- `src/nav/destination.ts`: the review joins the places a sign-in may come back to: a pack's id and a price's id, nothing else.

## Tests

`tests/reserve-price.test.tsx`: A01 (compared, reserved at the shop chosen, one reservation, the shop's units); the 24th hour (T2); a changed amount, a same amount confirmed again (T27); a lost answer sent once more under the same key (T54); a sixth unit; fewer units; the same product already held there; a zone added (T18); a guest (T19); another buyer's answer (T7, T11); offline; nothing in the phone's storage (T14).

## Words not in the frames (D6 of handoff 4)

« De 1 à 5. », « Saisis une quantité entre 1 et 5. », « Ce prix n'est plus disponible. », « Ce prix ne peut pas être réservé. », « Tu as déjà réservé ce produit dans cette boutique. », « Tu as trop de réservations en cours dans Le Prix du Jour. Retire un achat ou annule une réservation pour continuer. », « Il n'en reste plus à réserver. », « Revenir aux prix », « Voir mes réservations », « Hors connexion » with « Tu pourras réserver quand la connexion reviendra. ». The two sentences about the zone are ux §23's.

## Review

A fresh reviewer read the slice and ran it, with 30 mutations. No path sent a total, a version or a zone the buyer hadn't seen. What it found, and what was done:

1. A guard's list of the pages that open a shop's page (`tests/shop.test.tsx`) didn't name this review: named, as B22 at an offer is.
2. Leaving while « Réserver » was on its way forgot its key: a second press could send another one, and a lost first try could be said unconfirmed later. The try is now kept from the press. The same was true at an offer, and is fixed there too.
3. The zone outside Mes zones was a sentence a small screen could hide: it's ticked now (T18).
4. A refusal outlived the facts: another quantity typed is judged again, and « Voir mes réservations » closes the review.
5. Offline, « Réserver » was held with no reason: said now.
6. A changed price that couldn't be read again was said to be gone: it offers « Réessayer ».
7. A check that failed in the background wiped a good review: it stays.
8. The price's last instant while « Réserver » was on its way announced it gone before the reservation opened: nothing read meanwhile outranks the try.
9. The comparison under the review spoke when the price ended: a page under another one says nothing.
10. An empty quantity hid the price change: it stays, for the last quantity typed.
11. The amount seen travelled in the review's address, where a link could make up an old price: it's kept in memory.
12. A session ended by the server left the try in the emptied memory: nothing is written back.

Twenty-two mutations no test caught have a test now. Three of them stay uncaught because two guards cover each other: a second press while the button is already held, and the tick that both the button and the send wait for.

Then, from the phone shots of `app/st3-answer-price`: what became of a press was said under the page's bar on a small phone. The review's notice (« Ta réservation n’est pas confirmée », « Trop d’essais ») had the same fault, at an offer too, and a typed quantity makes the page longer. It's brought into view when it comes (`apps/mobile/src/ui/News.tsx`, shared with M09's two pages; `tests/reserve.test.tsx`).

A second fresh reviewer read that part alone, with 13 mutations, and found three faults, all fixed:

1. The same failure on a second press was neither brought back nor said, as the words hadn't changed: each press that ends with it brings it and says it.
2. « Trop d’essais » can also come from the server judging a quantity as it's typed, and the page moved under the buyer's hands: only a press moves it.
3. From React Native's source, Android can run a scroll before the body has grown by the notice, and stop short under the bar: it's asked 100 ms later. The Lab's `B22-non-confirmee` is now drawn as a press leaves it (`src/lab/AfterPress.tsx`), on its way then answered, so the emulator's shots show whether it's reached.

Two gaps in the shop's tests were closed with them. Ten faults put back on purpose, one at a time: nine are caught, and the tenth changes nothing (`tests/{reserve,reserve-price,answer}.test.tsx`).

## Read on the shots

The `app` run 51666469085 (`dcbbeb92b`), 1,644 shots: the 30 new ones read at 390, 320 and 200 %, the others compared with the run before (15 differ: B11 and B12, which gain « Réserver », B22-non-confirmee, and one status bar's icon). The notice stands above the bar at every size, so the scroll waits long enough. One fault, older than this slice and on every page: React Native on Android keeps the dashed edge of a held button once it can be pressed, so « Réessayer » still looked held. The edge is now said solid wherever a dashed one can go (`docs/LIMITATIONS.md`, `tests/edges.test.tsx`).
