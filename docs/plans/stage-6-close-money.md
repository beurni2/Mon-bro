# Each buyer's money and purchase after the end (`api/st6-close-money`)

Stage 6's slice 7c (`docs/plans/stage-6-api.md` sections 7 and 9; spec §12, §13; F09, F11), by the api thread, over the close of 7a and the purchase of 7b. When a plan succeeds, each buyer who counted gets three things at once: the one final price, what's above it back when they paid more, and what they collect at the shop.

## 1. What's added

| What | Where |
|---|---|
| The worker's job `campaign.place`, for every place still open when its plan ended | `campaign-end.ts` `finishPlace` (`endPlace` before), queued by `endCampaign` |
| For a buyer who counted in a plan that succeeded: the price of their order and their purchase | `finishPlace`, through `setFinalPrice` (`money/paid-orders.ts`) and `makePurchase` (`campaign-purchases.ts`) |
| The price and the purchase together, or neither | migration 0092, `app.check_place_sold` |
| The worker's key for pickup codes | `worker.ts`, `WorkerDeps.pickupKeys` |

The contract doesn't change.

## 2. What the job does

It reads what the plan's end left of the place: nothing changes any of it from there (T36). Then, in one transaction:

- **The place counted and the plan succeeded:** the order gets the final price. In the journal, what was paid goes to the shop up to that price, and what's above it is owed back to the buyer (T39). The purchase is made from the plan's pool, with its code. The refund leaves by its own job, as any other.
- **Any other place:** it ends, with its order, whose money is owed back. That's what the job already did for a plan its shop cancelled.
- **A place whose order has ended already** (its payment was taken back, or a case returned it): nothing. Whoever ended it did all of this, and had the plan's unit given back.

A buyer who paid a deposit gets nothing back: what's left to pay is the price less the deposit, at the shop. A buyer who paid in full gets what's above the final price.

## 3. Why one transaction for each buyer

A plan of a thousand buyers isn't one long transaction, which would hold the plan, its stock line and a thousand orders. Each buyer's job is short. A worker that stops leaves the others whole: some buyers have everything, and the rest have nothing yet, never a price without a purchase. Another worker takes the rest. The buyer's page says what they'll pay and what comes back from the instant of the close, because it reads the plan's end and not the job (7a).

The database keeps the pair (0092): at a commit, a plan's order has a final price if and only if its place has a purchase, at that same price.

## 4. The order of locks (T24)

The plan, shared; the product, shared; the stock line; then the order, and what `setFinalPrice` and `makePurchase` lock after it. The partner's word about the same payment holds the plan the same way before the order, so either waits for the other. The clock is read after the last of them (T1).

## 5. Tests

- `tests/src/pro/campaign-money.test.ts`, over the routes: a deposit and a full payment; a difference that goes back once though the partner never had the first request or stays silent; the same price for all; a worker that stops at the last step, once everything else is written; a case that gives the money back between the close and the job; and the payment taken back at the same instant, whichever comes first.
- `tests/src/db/plan-purchases.test.ts`: 0092 alone, with rows written by hand.
- `tests/src/pro/campaign-random.test.ts`: whole plans drawn at random. Buyers join, pay, are refused, leave or say nothing; the partner is late, answers only when it's asked, takes twice, or takes money back, before the close and after it; and the worker does its jobs in whatever order they're drawn. Then: one final price for all who counted, no order still open, each franc with the shop up to that price or back to its buyer once, and each piece in one place. Each run is drawn from its number, so one that fails is played again by it.

## 6. What the next slices take from here

- **7d, `api/st6-purchase-ends`:** what ends a purchase with its money. Until then, a payment the partner takes back, or a case that gives the money back, ends the order after the purchase was made, and leaves the purchase and its unit as they were. « Paid joins » is off until 7d is on `dev`.
- **8a, `api/st6-counter`:** the handover, and with it the shop's share.
- **9, `api/st6-studio`:** S06 counts the buyers of a decided plan whose order is still open minutes later. `campaign.place` never gives up (`worker-loop.ts` `NEVER_DEAD`), so one that keeps failing is only in the worker's log today.
