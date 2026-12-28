# A plan's purchase at the counter (`api/st6-counter`)

Stage 6's slice 8a (`docs/plans/stage-6-api.md` sections 7 and 9; spec §13, §14; A10; T25, T39, T42), by the api thread, over the purchase of 7b, the money of 7c and the ends of 7d. Until now the counter refused what a plan sold. From here the shop hands it over by the same page as any other purchase (M17): the buyer's code, what's left to pay, the shop's receipt number, « Confirmer la remise ».

## 1. What's added

| What | Where |
|---|---|
| The handover of a plan's purchase | `services/api/src/purchases.ts` `redeemPurchase`, `lockSaleOf`, `beforeCode` |
| What was paid online and the plan's warranty, on the receipt | `purchases.ts`; `campaign-purchases.ts` for the warranty before the handover |
| What the database asks of such a handover | migration 0095 |
| « Simulé » on a saving whose money was made up | `savings.ts`; `Saving.simulated`, optional, in the contract |
| No balance left to say once it's collected | `participations.ts` `pickup_balance_xof` |

The contract gains one optional field, `Saving.simulated`. No example shows it until the app reads it: its reader refuses a field it doesn't know in an example.

## 2. What the counter asks

The counter checks the same things in the same order as for any purchase (T25): that it hasn't ended and no case holds it, the amount the cashier confirms, the shop's receipt number when something is due, then the code.

- **What's due** is the final price less what was paid online, 0 F CFA included. When nothing is due, no receipt number is asked for and the handover is the whole act.
- **The receipt adds both up.** `paid_online_xof` and `paid_at_counter_xof` make the final price exactly, and nothing is left owing. Where more had been paid online than the final price, the receipt says the final price: what's above it goes back and is read with the payment (T39).
- **The last day doesn't stop it** (FQ135, T43). Money was paid, so a piece still there is handed over after its last day too.
- **What was sold keeps its warranty:** the plan's, as published (T72).

## 3. It's handed over once, or not at all

Two things can stop a plan's handover, and neither is on the reservation's own row: the buyer's money goes back, or the buyer reports a problem with the sale. Both happen under the lock of the sale's order. So the counter takes that lock after the unit, the reservation and the code (T24), then reads again whether the purchase has ended and whether a case holds it, and only then who confirms it and the clock (T1). Whichever comes first wins whole:

- the money went back first: the purchase has ended and nothing is handed over (STATE_CONFLICT);
- the report came first: the counter waits for its decision (PURCHASE_ON_HOLD);
- the handover came first: the partner's word or the report finds the piece handed over, and is a dispute about a sale made (T42, T43).

**Why the open case is asked at the counter and not in the money's own `handOver`.** `handOver` only tells the money that a sale was handed over. Since Stage 4 it accepts a sale whose case is still open, because a case may be decided before or after the product changes hands. The counter is what hands a piece to someone, so it's the one that waits; the database asks for it too (section 4).

**In the same transaction:** the unit leaves the stock, the reservation is collected, the code is void, the receipt is written, and the sale's money hears of the handover. FQ125's 48 hours start at that instant, for the deposit as for a full payment. The shop's share is what was paid online, never what the counter collected itself.

**The same confirmation sent twice** answers the same receipt, even while the first is still waiting (T25).

**A payment the partner speaks of again without settling it** stops nothing. If it says that it took back another sum than it had taken, the payment is one to check (« à vérifier »): its share waits for Finance, and the buyer, whose payment was confirmed, still collects.

**A payment the partner takes back after the handover** ends nothing. The goods are with their buyer, the sale stays made, and who bears the loss waits for Finance, as for any sale (Stage 4, slice 7).

## 4. What the database keeps (0095)

- A plan's reservation is collected whole or not at all, after its last day too, and never once its buyer's place had ended.
- Its receipt says what was paid online: with the counter's part, the final price.
- Nothing is handed over while its buyer's report about the sale waits for a decision.
- The counter and the money hear of the handover together, at the same instant. A receipt whose sale wasn't told, or a sale told with no receipt, is refused at commit.

For the other reservations nothing changes.

## 5. Who reads what (T7, T9)

`Saving.simulated` is new, for the buyer whose saving it is: the app shows « Simulation — aucun argent réel » with it (T44), and until it does, a plan's purchase in « Mes économies » doesn't say that its money was made up. Everyone else reads what they did. The shop's staff who confirm pickups read what was paid online and what's due, as before; the receipt goes to its buyer and to them. A saving is its buyer's alone.

## 6. Tests

- `tests/src/pro/campaign-counter.test.ts`, over the routes, once a plan has closed: a deposit, a full payment, the instant after the last day, each refusal, which keeps nothing, the receipt, the saving, the 48 hours and the payout after them; then the same moment for a handover and the partner's word, and for a handover and a report, each first in turn; the same confirmation twice; and two people of the shop at once.
- `tests/src/db/plan-purchases.test.ts`: 0095 alone, with rows written by hand.
- `tests/src/pro/campaign-random.test.ts`: the plans drawn at random now hand some purchases over, and the partner takes some of those payments back.

## 7. What the next slices take from here

- **8b, `api/st6-not-supplied`:** « Je ne peux pas fournir » (M16; done, `docs/plans/stage-6-not-supplied.md`); then what a plan saved its buyer, and what that says once money went back (B27; done, `docs/plans/stage-6-savings.md`); then a piece nobody collected (done, `docs/plans/stage-6-purchase-cases.md`).
- **9, `api/st6-studio`** (`docs/plans/stage-6-studio.md`)**:** S06 reads the sales handed over with the plan.
