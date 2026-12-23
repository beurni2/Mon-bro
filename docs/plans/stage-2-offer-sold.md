# Stage 2, after slice 8: an offer sold sells again, and when its buyer accepted it (`api/st2-offer-sale`)

Two small changes to slice 4's offers (`docs/plans/stage-2-offers.md`), promised to the app lane on 2026-12-22 at 23:38 UTC for M06 / Révision acceptée (handoff 3's part 2, F24). Sources: spec §4 ("Reopen for another unit only on explicit buyer action with fresh dates and stock"), §5 (an offer's versions); ux M06, B08; T8, T9, T20, T26, T27.

## 1. The offer sold, once its buyer reopens the request

**What was wrong.** A fulfilled request opens again for another unit (`renewIntent`), as a new revision that every earlier offer waits for (T26). The offer already handed over didn't wait: `offerRows` read it `reserved` for good, whatever the revision. Its shop could send a new version (`reviseOffer` asks the request's state, not the offer's own sale), but the offer still read `reserved`, so the buyer couldn't reserve it (`createReservation`, STATE_CONFLICT). And its shop couldn't send another offer from the same registration either (one per registration, FQ83). The shop that sold the first unit was the only one that couldn't sell a second. The app lane's reviewer found the first half by reading the code; the test below reproduced both.

**What changes.** `services/api/src/offer-states.ts`, one lookup for every reader (`offerRows`): the reservation of the offer's current version, held or handed over. An offer is reserved while one is held, or once one was handed over **for the revision the request is still at**. Once the request is open again, the offer sold reads as every other earlier offer does, by the same rules in the same order (`buyerState`, `branchState`), with one exception for its shop, below the table:

| The request | The offer sold reads, to its shop / to its buyer | Its shop may |
|---|---|---|
| Fulfilled, or closed from there | `reserved` / `reserved` | nothing |
| Opened again, the offer valid, a unit free | `to_reconfirm` / `to_reconfirm` | revise it or withdraw it |
| Opened again, its last unit sold | `withdrawn` / `withdrawn`, until the shop records another unit | withdraw it for good; a revision answers STOCK_CONFLICT |
| Opened again, past the offer's validity | `expired` / `expired` | revise it or withdraw it |
| Opened again, and the offer revised | `sent` / `active`: the buyer may reserve it | revise it or withdraw it |
| Opened again, then closed | `reserved` / `expired` | nothing |
| Opened again, another offer reserved | `reserved` / `to_reconfirm` | nothing |
| Opened again, another offer sold | `reserved` / `expired` | nothing |
| Opened again, while the branch no longer answers it | `reserved` / `withdrawn` | nothing |
| Opened again to the branch, from another of its products | `withdrawn` or `ended` / `withdrawn` | withdraw it |

**The exception: a shop is told that its buyer came back only while it still answers the request (T65).** To its shop, an offer sold leaves `reserved` only while the request is open again to that branch (`standings`: the predicate's own matches), from the registration sold or from another of its registrations. Its lead is open then, so the offer reads as an unsold one would: taking the sale for a hold there would keep the shop from answering (the last review found that). A shop that paused or removed the product since the sale, or no longer reaches the zone, keeps reading the offer as sold, its date included, whatever its buyer does next. The first build let it read `withdrawn`, which only a reopening can cause after a sale; the second privacy review found it. Once the request closes, or another offer is reserved, an offer sold reads as sold again, for every shop alike.

The buyer may decline the offer sold while the request is open again to its branch, as any earlier offer, and a decline is final for that registration on this request (T27, FQ83). Otherwise a decline answers STATE_CONFLICT: its shop reads the offer as sold, and `declined` after a sale, or its event, would tell it that the request had opened again (T65; the last review found that).

`withdrawOffer` and `declineOffer` ask the shop's own state (`branchReads`) instead of a copy of the rule. The sale itself stands on its reservation, its purchase and its receipt, which keep their own terms (T72) and never read the offer. The database already takes a second reservation of an offer once the first is no longer held (`reservation_held_per_offer`). `db/migrations/0047_reservation_by_offer.sql` adds one index, since the lookup now runs for each offer listed and 0027's index holds only those held.

A refusal of the revision was considered and set aside: it would keep the shop that sold the first unit from selling another, against spec §4 and the contract's `renewIntent`.

## 2. What its shop reads of it (`BranchOffer`, two optional fields)

- **`accepted_at`**: when the buyer accepted the current version, by reserving it (T27). There while the offer reads `reserved`, and only then, read in the same statement as the state; no new version is sent meanwhile, so it's always the current version's. F24 draws "La version 2 de votre offre est en vigueur" and "Acceptée le 2 décembre à 13:40". Never the reservation's id or state, nor that a sale was completed, cancelled or lapsed: the staff who answer requests may not all read reservations (`confirm_pickups`; a sales clerk is FORBIDDEN on M12), and F24 draws no link to one (T9, T20). A clerk who reads a date more than a day old may work out that the goods were handed over, as one who watched `reserved` stay already could: it's their own branch's offer, and a date that vanished at the handover would say it outright.
- **`previous`** (`OfferVersion`, as the buyer's has): the version before the current one, for "Comparer avec la version précédente". There from version 2 on, whatever the budget, so its absence never tells a shop that the buyer didn't see a version (T8). This changes `docs/plans/stage-2-offer-previous.md` section 2's last line; it's the shop's own earlier terms.

Both are in `createOffer`'s, `reviseOffer`'s, `withdrawOffer`'s and `getBranchOffer`'s answers, not in the list. A replay answers as first made (T54). The projection (`authz/projections.ts`) and the leak scanner's own copy name them for the `lead` audience; the scanner's list of images adds the version before's catalog squares.

## 3. Tests first

- `tests/src/counter/purchases.test.ts`:
    - "opens again for another unit…": held, sold, reopened, revised at another price, reserved and handed over again. At each step the state its shop, its buyer, the shop's list, its lead and its Accueil read; the version sold can't be reserved again (OFFER_STALE); two receipts, the units moved once each.
    - "its last unit sold, the offer reads withdrawn…": STOCK_CONFLICT on a revision, to reconfirm once a unit is received, as sold to its shop and `expired` to its buyer once the request is closed.
    - "once its request is open again, the offer sold may be withdrawn…": expired past its validity, withdrawn, and the sale stands.
    - "never tells a shop that no longer answers the request that its buyer came back…": for a shop that paused the product and for one no longer allowed to answer requests, its product still active: the offer, the offers, the lead, the leads and the Accueil the same to the byte before and after a reopening, a close and the product's return; no withdrawal, no decline, no event.
    - "reads a sold offer as any earlier one to a shop the open request reaches through another product…".
    - "a second unit's reservation cancelled, then lapsed before any release…": the first sale never counts for the second, with the line's units at each step.
    - "another shop sells the next unit…", and a third round.
    - "a renewal committed while a withdrawal waits on the offer sold…".
    - "tells its shop when an offer was accepted while it reads reserved, and only then…": absent after a cancellation and at the deadline before any release, there while a case holds it past the deadline.
- `tests/src/requests/offers.test.ts` "shows an offer its shop revised from above the budget to under it…": the shop reads its version before, the buyer doesn't.
- `tests/src/privacy/matrix.ts`: `getBranchOffer` on an offer its buyer reserved and on one handed over, for every role; the reservations' ids are planted, and visible only to those who confirm pickups.
