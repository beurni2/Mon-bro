# What ends a purchase with its buyer's money (`api/st6-purchase-ends`)

Stage 6's slice 7d (`docs/plans/stage-6-api.md` sections 7 and 9; spec §12, §13, §17; F10, F14), by the api thread, over the purchase of 7b and the money of 7c. A buyer's money can still go back after the plan's end: the partner takes their payment back, or a case decides that it's returned. Until now their purchase stayed ready to collect. From here it ends with the money. While the case is open, the counter waits. And a shop reads what its plan brought (M15).

## 1. What's added

| What | Where |
|---|---|
| A purchase reads ended from the instant its buyer's money goes back | `services/api/src/reservation-holds.ts` `endedWithMoney`, read by `reservations.ts`, `purchases.ts` and the dashboard |
| A case about the sale keeps the counter waiting until it's decided | `reservation-holds.ts` `heldByCase`; `support-cases.ts` `holdsHandover` for the case's own page and Studio's queue |
| The worker's job `campaign.purchase`, which gives the unit back | `campaign-end.ts` `endPurchase`, queued by `campaign-places.ts` |
| The plan's `result`, for its shop | `campaign-result.ts`, in `getBranchCampaign` |
| What the database asks of a plan's purchase that ended | migration 0093, `app.check_reservation_whole` |

The contract doesn't change.

## 2. How a purchase ends

**One thing ends it: its buyer's place in the plan ends with their money.** The place ends in the transaction that says the money goes back, as it did before the close (6c). It's the partner's word, or a case's decision.

**Every page reads it at that instant.** The reservation is `resolved` and the purchase `cancelled`, and their buyer reads why. There's nothing left to pay. The code and a new one are refused, so nobody hands the piece over. No job has to run first (T1).

**Then a job gives the unit back,** once, to the shop's free stock, and the code is void (T13, T22). It covers first what the shop is short of (spec §9). Why not in the same transaction: the partner's word locks the order, and the stock's line comes before the order in the fixed order (T24). Taking the line there could stop two workers on each other. Two decisions of that kind were already made the same way (Stage 4's recovery, and the units of a plan that ended).

If the purchase isn't made yet when the money goes back, there's none to end: the plan's own job gives the unit back (7b).

The job never gives up (`NEVER_DEAD`). Only a server from before this slice could end a purchase without it, and « Paid joins » is off on `dev` until this one runs there. If it's ever put back to an older server with « Paid joins » on, that server lets such a job die, and the unit stays set aside until the job is queued again by hand.

**Who reads why.** Its buyer, and those at the shop who read its money cases. A cashier reads that the purchase ended and that nothing is to be handed over, never which of the two ended it (T9). One reason is said at the counter: the shop couldn't supply (M16, slice 8b), because the shop itself said it.

## 3. While a case is open

A buyer's case about the sale keeps the counter waiting (T25): the purchase stays theirs, `on_hold`, and is in the shop's « on hold » list instead of « ready ». The hold is read from the case itself, never kept a second time, so the two can't disagree. It's over when the case is decided for the shop, or when the purchase ends. If the buyer appeals a decision for the shop, the counter waits again until Studio has answered (FQ128).

The case's page and Studio's queue say that it keeps something from being handed over, as they do for a pickup problem, and such cases come first in the queue.

A case opened because the partner took the money back holds nothing: the purchase has ended.

## 4. What a plan brought its shop (M15)

From the decision on, for a plan that succeeded: the final price, how many buyers counted, what was paid online, what the counter collects in all, and what's left of it to collect; then how many purchases are still to hand over, handed over, late, on hold and ended.

- **The price and the buyers are the end's, for good** (T36). The rest is counted at each read from what became of each place that counted. So « to hand over », « handed over » and « ended » add up to the buyers from the first read after the decision, though some purchases aren't made yet.
- **What was paid online stops at the final price.** What's above goes back to its buyer (T39) and is nobody's sale. What goes back after the handover leaves it too (`docs/plans/stage-6-small-server.md`).
- **« On hold »** counts the sales a case keeps from being handed over, before their purchase is made too.
- **« Late »** counts the purchases still to hand over once the plan's last pickup day is over (FQ135). Nothing ends them.
- **A buyer who paid after all,** once the plan was decided, isn't in it: they never counted, and their money goes back whole.

Only the plan's own page has it, for those who read a plan of the shop. The list and the public page don't.

## 5. What the database keeps (0093)

A plan's reservation can be `resolved` only once its buyer's place has ended, and then only whole: its unit given back once and its code void. Until the job comes, it's still stored reserved with its unit, and only its place has ended: that's allowed. For the other reservations nothing changes: `resolved` still means that a case cancelled it.

## 6. Tests

- `tests/src/pro/campaign-purchase-ends.test.ts`, over the routes: a payment taken back after the purchase, read ended everywhere before any job; its unit given back once whichever worker does it, by two at the same moment too, or used first for what the shop is short of; a case that keeps the counter waiting, then ends the purchase, lets it go on, waits again for an appeal, or is overtaken by the partner's word; what the plan brought, from the decision on, with a buyer who ended, one still checked at the decision, and a last day that passes.
- `tests/src/db/plan-purchases.test.ts` and `tests/src/db/reservations.test.ts`: 0093 alone, with rows written by hand.
- `tests/src/pro/campaign-random.test.ts`: the plans drawn at random now give back the unit of every purchase that ended.

## 7. What the next slices take from here

- **8a, `api/st6-counter`** (done, `docs/plans/stage-6-counter.md`): the handover itself. The reservation's own row doesn't settle it: a place ends, and a case opens, under the order's lock. So it reads again, once it holds the order, that the purchase hasn't ended and that no case holds it (T25; `endedWithMoney`, `heldByCase`, not the stored `on_hold`), and the database refuses `collected` for a place that has ended. Its tests are also the first to read `handed_over`, and what's left to collect apart from the counter's total.
- **8b, `api/st6-not-supplied`** (done, `docs/plans/stage-6-not-supplied.md`): « Je ne peux pas fournir » (M16) ends a purchase by this same path, and its reason is said at the counter.
