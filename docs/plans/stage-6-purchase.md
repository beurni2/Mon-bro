# What each buyer collects from a plan (`api/st6-purchase`)

Stage 6's slice 7b (`docs/plans/stage-6-api.md` sections 7 and 9; ADR-078), by the api thread, over the close of 7a. When a plan succeeds, each buyer who counted has something to collect: a reservation and a purchase as any other, of a fourth source, at the plan's final price. This slice gives the database that source, writes the function that makes one, and shows it in every read of a reservation or a purchase. The worker calls that function from 7c, with the money of the close (`docs/plans/stage-6-close-money.md`). The counter hands one over from 8a.

## 1. What's added

| What | Where |
|---|---|
| The source `campaign`, one for each place that counted, with the plan's terms and its final price | migration 0091, `app.keep_reservation` |
| Its unit: `allot`, from the plan's pool to the buyer's reservation | migration 0091; `campaign-pool.ts` `allotUnit`, `stock-ledger.ts` |
| The units a plan that has ended still keeps for its buyers | migration 0091, `app.units_kept` |
| Making one: the reservation, its unit, its purchase, its first code, its event | `campaign-purchases.ts` `makePurchase`; `reservation-making.ts` `insertReservation`, `keepPurchase`, shared with every other reservation |
| The way to it: `reservation_id` and `purchase_id` on the buyer's place, `purchase_id` on its payment | `participations.ts` `participationOf`; `money/payment-reads.ts` |
| What a plan adds to a reservation's reads | `campaign-purchases.ts` `ofPlan`, `fromPlan`, `campaignPart`, `paymentPart` |
| Whether a reservation is still there to collect, in one place | `reservation-holds.ts` `heldAt`, `lapsedAt` |

The contract gains one optional field, `campaign_id` on a stock movement. 2a and 2b declared the rest.

## 2. What it's like, and how it differs

- **Its terms are what its buyer paid for:** the branch, the product and its version, the condition, the place and the last day of collection as the plan was published, and one unit at the final price. The database reads them again from the plan and refuses any other.
- **Its unit was promised when the plan was published.** It comes from the plan's pool and never from free stock, even when the line is short of units: the shop's exception already says it owes them (spec §9).
- **What's left to pay** is the final price less what was paid online, or nothing. When more was paid online than the final price, `paid_online_xof` says the final price: what's above it goes back and is read with the payment (T39).
- **No deadline ends it** (T43; FQ135). Past its last day of collection it reads `late`; its code still works, its unit stays held, and it still reads « à retirer ».
- **Its buyer doesn't cancel it.** They leave a plan before it closes, or not at all (F14).
- **A case about it is its payment's** (ADR-078). A pickup or purchase case knows nothing of the money, so opening one that names it answers INVALID_REQUEST on `subject`; the app already offers the payment's.
- **The counter refused it at first** (STATE_CONFLICT). Slice 8a hands it over, with its receipt and its share (`docs/plans/stage-6-counter.md`).

## 3. The units (T22)

A plan that has succeeded keeps one unit for each buyer who counted, until that buyer's reservation holds it. A buyer whose money goes back before their purchase is made leaves theirs to free stock: ending their place has the job of the plan's units run again (`campaign-places.ts` `lookAtOnce`). The database counts them itself (`app.units_kept`) and refuses a movement that would leave fewer in the pool, or give back anything but exactly the rest. A plan's reservation takes its unit from there and nowhere else: a unit of free stock beside it is refused. So the job that returns the units and the one that makes the purchases can run in any order, again, or together.

**An archived product.** While a plan's buyer waits for a unit, the shop still says what's missing of it, by a count or a loss, whether the unit is in the pool (0080) or in their reservation. Nothing else moves an archived product's stock.

**A line short of units** has an exception, which names the reservations held as it opened. A plan's purchase may be made while it's open, when no other reservation could: it isn't added to that one, since a snapshot stays as taken, and is in the next.

## 4. Who reads what (T7, T9)

- **The buyer:** `campaign` on their reservations and purchases, and the payment's id on the page of each one, never in a list. Their place in the plan and its payment lead to both (B21, B28).
- **The shop's staff who confirm pickups:** the same `campaign`, never the payment's id nor who paid. The board of purchases is filtered by plan (`campaign_id`): another shop's plan lists nothing.
- **The shop's staff who read its stock:** which plan a movement is for. A plan's id is public.

## 5. The order of locks

`makePurchase` takes no lock of its own. Its caller holds the plan and the variant, shared, then the plan's stock line, and reads the clock after them (T1, T24). No other command waits on one of those behind a reservation.

## 6. Tests

- `tests/src/db/plan-purchases.test.ts`: each rule of 0091 by itself, with rows written by hand: the terms one by one, a place that didn't count or has ended, one made long after the last day, another plan's unit at the same shop, a second unit from free stock, the shapes of `allot`, a line short of units, an archived product.
- `tests/src/pro/campaign-purchases.test.ts`, over the routes, once a plan has closed: a deposit and a full payment, a buyer the partner took money from twice, the last day and the instant after it, what's refused, the shop's boards beside another shop's, the stock's history, the same pack reserved at the shop's own price, a buyer whose money goes back before their purchase is made, and the same purchases asked for five times at once, which makes each once.
- The privacy matrix has one, read by its buyer, by the counter of its shop, and by nobody else.

## 7. What the next slices take from here

- **7c, `api/st6-close-money`** (done, `docs/plans/stage-6-close-money.md`): the worker's job that sets each order's final price, makes its purchase and sends back what's above the price, in one transaction.
- **7d, `api/st6-purchase-ends`:** what ends a purchase with its money: a case decided, a payment taken back; then what a plan earned (M15). 0091 refuses `on_hold` on a plan's reservation, while its payment's case may hold the handover: 7d reads that hold from the case (`docs/plans/stage-6-purchase-ends.md`).
- **8a, `api/st6-counter`** (done, `docs/plans/stage-6-counter.md`): the handover, its receipt with the plan's warranty, a purchase collected after the last day, and a saving that says it's simulated.
- **8b:** what a plan's purchase saved, and against which price (done, `docs/plans/stage-6-savings.md`).
