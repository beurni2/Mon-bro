# Leaving a plan, and a plan cancelled with buyers in it (`api/st6-leave`)

Stage 6's slice 6d (`docs/plans/stage-6-api.md` section 9), by the api thread, over the places of 6a (`docs/plans/stage-6-join.md`) and what a payment makes of them (`docs/plans/stage-6-admit.md`). From here a buyer can press « Annuler ma participation » (B20), and a shop « Annuler le plan » (M14) whoever is in it. Both give back all that was paid for the product. « Paid joins » stays off on `dev` until 7d.

## 1. What's added

| What | Where |
|---|---|
| `cancelParticipation`: `POST /v1/participations/{participation_id}/cancellation` | `services/api/src/campaign-leave.ts` |
| `leavePlace`, beside `settlePlace`: the place, then its order, whose money is owed back in the same transaction | `services/api/src/campaign-places.ts` |
| A plan's cancellation counts who had paid, and writes a job for each place still in it | `services/api/src/campaign-end.ts` `endCampaign` |
| `campaign.place`, the worker's job that ends one place of a cancelled plan | the same, `finishPlace` since 7c |
| What a page says of a cancelled plan, for its shop, for everyone and for each buyer, read from the decision itself | `services/api/src/campaign-view.ts`, `participations.ts`, `money/payment-reads.ts` |
| The database holds an end to the buyers it counts, a buyer's leaving to the hour the plan gave for it, and a cancelled plan's places to that reason alone | migration 0088 |

The contract doesn't change: 2a and 2b declared both routes and every field.

## 2. A buyer leaves

- **Until the plan's `cancel_before`**, by the server's clock read after the locks (T1, T3): a millisecond before is in time, the instant itself isn't. The shop chose that hour, or it's the close. After it, or once the place or the plan has ended, STATE_CONFLICT. Another's place answers as one that isn't there (T7).
- **The place is free at once**: the plan's count goes down, the price may go back up for the others (T37), and the next « Payer » may take it.
- **What was paid is owed back at once**, in the same transaction: the order ends, `buyer_cancelled`, and its refund leaves by the worker as any other (T39, T41).
- **A payment not settled yet** leaves the place too (T35). Its page isn't offered any more, and one the partner hasn't been asked for never is. If the partner takes the money all the same, it goes back whole, with the reason of any payment that comes too late, `no_place`. Until that payment is settled its buyer can't start another for the same plan.
- They may come back later, with a new quote, a new place and a new payment.

## 3. A shop cancels

One decision, then the work (`docs/plans/stage-6-api.md` section 6):

1. **The decision,** under the plan's lock: the plan ends, with who cancelled, when, and how many had paid. It may come until the plan is decided, after its close too. It writes one job for the units and one for each place still in the plan, held or paid.
2. **What everyone reads, from that instant,** whatever the worker has done: the plan is cancelled, with its count for good; each buyer's place has ended, `plan_cancelled`; what they paid is « à venir » (`refund_owed_xof`), and no payment page is offered. It isn't said to be given back before the partner says so (T34). Their payment's own page and « Mes paiements » say what's owed once the worker has ended the place, a moment later.
3. **The units** go back to free stock once, all of them (4c).
4. **Each place ends by its own job,** with its order, `seller_cancelled`, which owes its money. A stop between two buyers loses nothing and repeats nothing: a place ends once.

**Money that comes between the decision and that job gives no place**, whatever its hour: it goes back whole, and the partner's word then ends the place by itself. **Money the partner takes back in between** isn't owed a second time. Either way the buyer still reads that the plan was cancelled: why a place ended never changes once it's been said.

**A plan with many buyers.** The decision writes its end and its jobs in three statements, whatever their number, and holds nobody's order. The worker then has a job for each place and a refund for each paid one, all due at once, and does one job at a time. So that nobody who's paying waits behind them, what asks the partner to open its page, and what the partner says of a payment, go before every other job but those an hour late (`services/api/src/jobs.ts` `claimJob`; 7a then gave them a place of their own in the worker, `docs/plans/stage-6-close.md` section 3): a place is held for five minutes only, and a question that comes after them isn't asked at all (T35). How long a plan of a thousand takes from end to end is one of Stage 8's measures.

The page already gives the shop, before it asks, how many buyers and which whole sum go back (`if_cancelled`). The count that's kept is the one under the lock.

## 4. The order of locks

Both take the plan's row first, as every end of it, « Payer » and the partner's word do (ADR-079); then, for a place, its order (T24). The job of a place takes the plan's shared: it has ended for good. The decision of a cancellation takes no order: with many buyers it would hold the plan while it locked each of theirs.

## 5. Tests

- `tests/src/pro/campaign-leave.test.ts`, over the routes, the partner's page, its messages and the worker: a paid place, one being paid, one not asked for yet; the hour itself and a millisecond before; the same press twice; a plan cancelled with one paid, one being paid and one whose five minutes are over; money that comes before and after each job; money taken back meanwhile; after the close; a stop between two places, two workers at once and a job that runs twice; a buyer who reads while the worker ends their place. Four races, each order played on real connections: leaving against the partner's word, against « Payer » for the last place, and against the shop's cancellation; and that cancellation against the partner's word.
- `tests/src/pro/campaign-admit.test.ts`: another sum than asked, and a case decided for the buyer, once the buyer left or the plan was cancelled.
- `tests/src/uploads/worker.test.ts`: which job goes first.
- `tests/src/db/participations.test.ts`: what the database refuses by itself.
- The privacy matrix has the new route's rows.

## 6. What the next slices take from here

- **7a, the close,** decides with buyers in it: it replaces the wait of `closeCampaign`, and `check_campaign_end`'s refusal. Its jobs end the places that don't count through the same `campaign.place`.
- **9, Mon Bro's own cancellation** is the same end, with an operator and a reason (S06). A refund's reason for it isn't in the contract yet: the web and app lanes are told before it is.
