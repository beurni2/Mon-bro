# A place follows its payment (`api/st6-admit`)

Stage 6's slice 6c (`docs/plans/stage-6-api.md` section 9), by the api thread, over the places of 6a (`docs/plans/stage-6-join.md`) and the partner's page of 6b (`docs/plans/stage-6-partner-page.md`). Until now a place was taken and its payment asked for, and whatever the partner answered changed the money alone. From here « Tu participes ! » is true: the partner's word confirms the place, or ends it, in the transaction that records the money. « Paid joins » stays off on `dev` until 7d.

## 1. What's added

| What | Where |
|---|---|
| `settlePlace`: brings a place to what its order and its payment say | `services/api/src/campaign-places.ts` |
| `mayAdmit`: whether money taken at an instant may still give the place | the same |
| `lockPlanOf`: the plan's lock, before the order's (ADR-079, T24) | the same |
| The five moments that call them: the partner's word, a payment never asked for, a case decided for the buyer, two people matching another sum, and one person giving it back | `services/api/src/money/payment-word.ts`, `payment-jobs.ts`, `give-back.ts`, `services/api/src/case-decisions.ts` |
| The database refuses, at the commit, a place that says otherwise than its order and its payment, and one that ended while its order goes on | migration 0086 |
| `participation.confirmed` and `participation.ended`, with ids alone (T46) | the same, `services/api/src/command.ts` |

No route and no answer changes: B20 and the plan's page read places as they stand.

## 2. What a payment makes of its place

| The payment | The place | The money |
|---|---|---|
| The partner took the sum asked, and the place may be given (section 3) | `confirmed`; it counts, and the price may fall (T37) | Pays the order |
| The same, but the place can't be given any more | Ends, `no_place` (F05) | All of it owed back at once, the partner's fees included |
| Refused, or never asked for in time | Ends, `payment_failed`; the buyer may try again with another quote | None was taken. If the partner says later that it took the sum asked, it goes back whole; another sum waits for a person |
| Nothing known yet | Stays: `paying`, then `checking` once its five minutes are over (T35) | |
| Another sum than asked (F13) | Stays `checking`, and holds the place as any other: for its five minutes, or until the plan ends if they went past the close | A person looks (section 4) |
| Taken back by the partner, whether we had heard of it first or not (F10) | Ends, `payment_taken_back`; it counts no more | Nothing is owed |
| A case decided for the buyer (T43) | Ends, `dispute` | All of it owed back |

A place that ends without having been paid ends its order too, so nothing can pay for it later. Every change here holds until the plan ends. What happens to a place's money and purchase after that comes with 7c and 7d.

## 3. When late money still gives the place

Two times count: the partner's own time of the debit, against the close (spec §12), and the moment we hear of it, once the five minutes are over (spec §11):

1. **Money taken at the close or after gives no place** (T3), whatever the place.
2. **The place is still held** while its five minutes run. If they went past the close, it's held until everything is known (F15): it's confirmed however late we hear of money taken before the close, even if the plan takes nobody new (FQ143).
3. **Its five minutes over, the buyer hasn't lost it by that alone** (T35). It's given back to them if, when we hear, the plan is open, takes new buyers and has a place free. If someone else has taken the last one, it stays theirs, and the late money goes back (F05). So does money taken before the close and heard of after it, when the five minutes had ended by then: that place wasn't held any more (0083).

The last place is decided under the plan's lock, for « Payer » and for the partner's word alike: whichever takes it first has it, and the other reads that the plan is full, or gets their money back. The database counts too (0083).

**One case a buyer may find hard.** Someone who presses « Payer » in the last seconds before the close may have the money leave after it. That money goes back. The partner's page already ends at the close; its own delay is the partner's (FQ21).

## 4. Another sum than asked

When the partner took more than asked, two people may still say that it pays for the order (« match_payment », FQ127), while the place can be given as section 3 says; the rest goes back. Once it can't, Studio no longer offers it, and the approval of one already proposed is refused (`PREVIEW_STALE`). Less than asked never pays. What's left is giving the money back, which ends the place, `amount_mismatch`.

## 5. The order of locks

Whoever applies a word to a payment, or decides a case about one, first reads which plan its order is a place in, locks that plan, then goes on as Stage 4 did: the order, its debits, its payment. A place names its plan and its order for good, so what was read can't change. An order that isn't a plan's takes no more locks than before.

`ops money` refuses an act on a plan's order: it plays Stage 4's orders alone, and would leave the place behind.

## 6. Tests

- `tests/src/pro/campaign-admit.test.ts`, over the routes, the partner's page, its signed messages and the worker: every row of section 2; each message twice, late, or untrue (F04); late money with a place free, with none, and while the plan takes nobody new; around the close; a sum matched, or given back; a case decided; the catalog changed under a paid place (CAT-11); and what the database refuses by itself. A second debit for the same place; the very instant of the close, and of the five minutes that end at it. Two races, several times each: late money against « Payer » for the last place, and a case's decision against the partner taking the money back.
- The suites of payments, refunds, corrections, statements' differences and cases, unchanged: a payment that's for no plan does what it did.

## 7. What the next slices take from here

- **6d** ends a place by its buyer, or with its plan, under the same lock; a payment still on its way then goes back by `no_place`.
- **7a** asks the partner about every place held over the close before it decides, and ends those it can't confirm.
- **7c and 7d** take over from `settlePlace` once the plan has ended: a payment taken back, or a case decided, then ends a purchase.
