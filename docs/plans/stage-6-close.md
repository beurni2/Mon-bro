# Closing a plan at its one final price (`api/st6-close`)

Stage 6's slice 7a (`docs/plans/stage-6-api.md` sections 6 and 9), by the api thread, over the places of 6a, what a payment makes of them (6c) and their end with a plan (6d). Until now a plan that had a buyer couldn't be decided. From here the worker closes it: it checks the last payments, counts who paid, and sets one price for everyone, once. « Paid joins » stays off on `dev` until 7d.

## 1. What's added

| What | Where |
|---|---|
| The close with buyers: the list, the last payments' check, the decision | `services/api/src/campaign-end.ts` `closeCampaign`, `endCampaign` |
| The list itself, read from what each place keeps | migration 0090, `app.places_at_close` |
| `app.campaign_check`: when the last payments' ten minutes began and end | migration 0090 |
| `app.campaign_roll`: for each place, whether it counted, and why not | migration 0090 |
| `campaign_end.final_xof`, and what holds the count, the outcome and the price to each other | migration 0090 |
| What the plan's end says of a place still open then, for good | migration 0090, `app.campaign_says`; `campaign-places.ts` `comesTo` |
| The units a successful plan keeps: one for each buyer who counted | `campaign-pool.ts` `drainPool`, migration 0090 |
| What the pages say of a decided plan, for everyone, its shop and each buyer | `campaign-view.ts`, `branch-campaigns.ts`, `participations.ts` |
| Payments followed several at once, beside the worker's other jobs | `worker-loop.ts` `runWorker`, `jobs.ts` `claimJob` |

The contract doesn't change: 2a and 2b declared every field.

## 2. Who counts (T3, T34, T36)

**The list** is who was in at the close's instant: each place paid by then, and each one whose five minutes still ran. Nobody writes it at the close. Each place keeps the instants that say it, and they never change, so the list reads the same whoever looks, and however late the worker wakes. Its result is kept with the decision.

- **A place on the list counts** once the partner says it took the money before the close, and the sum is right. That may be heard after the close (F15).
- **What comes from the close on moves nobody else's price** (spec §12). A buyer who counted, and whose money goes back afterwards, by the partner or by a case, still counts for the others (F10). The partner's own hours say when it took the money and when it gave it back, not when we heard of it nor in what order: a payment taken before the close and given back after it counts even when « taken back » is the first thing heard of it.
- **What was undone before the close, and is known by the decision, doesn't count:** a buyer who left, a payment taken back, a case decided.
- **A cancellation sets no price,** so it counts otherwise: those whose money it gives back, which is what its shop is told, before and after (`if_cancelled`, `back_xof`).
- **A place whose five minutes were over by the close** isn't on the list and nobody waits for it, unless the partner's word that it was paid had reached us within them (ADR-109, `docs/plans/stage-6-places-in-time.md`). It ends with the plan, and money that comes for it goes back whole (T35).

## 3. The check, then the decision

1. **At the close,** the worker looks at the list. If the partner hasn't answered for some of its payments, it's asked about all of them at once.
2. **For ten minutes at most,** from that first question (FQ25). A worker that wakes late gives them their ten minutes all the same. As soon as the last one has its answer, the plan is decided (FQ142).
3. **The decision,** in one transaction under the plan's lock: how many counted, successful or not, the final price, the version of the rules (1), and what's said of each place. It writes the job of the units and one for each place still open. It takes no order's lock.

The final price is that of the greatest threshold reached by how many counted; below the minimum there's none. The database works both out again from the plan's own terms and refuses any other (`check_campaign_end`). It refuses a decision that comes before the close, or before those ten minutes while an answer is still missing, and a second one, whatever it says.

**Amounts aren't stored with the decision** (the stage's plan said they would be): what's left at pickup and what comes back follow from the terms, which never change, and from the final price. They're the domain's (T39).

**The partner may be slow.** It can take twenty seconds to answer for one payment. The worker now follows eight payments side by side, apart from its other jobs, so thirty silent ones are asked about in under a minute and a half, not in ten, and someone who's opening the partner's page doesn't wait behind them. Slice 6d let payments go ahead of the other jobs; they now have a place of their own, and a plan's close goes with them: it asks the partner nothing, and it doesn't wait behind the refunds of the plan that closed before it. No job keeps a connection while the partner thinks, and none takes a second one inside a transaction, so nine at once can wait for the worker's four connections and never for each other.

## 4. What everyone reads, from the decision's instant

| Who | A successful plan | One below its minimum |
|---|---|---|
| Everyone (B16, W01) | `successful`, how many counted, « Prix final », when it was decided; the price reached is marked in the list | `unsuccessful`, how many had paid, no price marked |
| Its shop (M14) | the same. What it earns (M15's `result`) comes with 7d (`docs/plans/stage-6-purchase-ends.md`) | the same, and the sum that goes back |
| A buyer who counted (B21) | `counted`: what's left to pay at the shop, or what comes back when they paid in full, « à venir » | ended, `minimum_not_met`, with what comes back |
| One who didn't | ended, and why: not confirmed in time, refused, another sum… | the same |

The place of a buyer who counted in a successful plan stays open in the books until its own job gives it its final price and its purchase (7c, `docs/plans/stage-6-close-money.md`). Any other ends by its own job, as a cancelled plan's do.

**The units:** a successful plan keeps one for each buyer who counted and gives the others back at once, covering first what the line is short of. A plan below its minimum gives them all back.

**What someone was quoted there without joining** is dropped with the units: it says who looked at the plan, and nothing any more.

## 5. The order of locks

The close and the decision take the plan's row alone (ADR-079), then write its jobs, in the order of what they're about. What ends the wait early, each payment's own answer, already holds that row: it has the plan looked at again at once. A decision comes before or after a cancellation, a payment's answer or a case, never during: whichever takes the row first.

## 6. How it was measured

By hand, not by a test: a plan of a thousand places, all paid, was decided in under 0.1 second in a session (0.10 to 0.13 when the whole of Stage 6 was there: `docs/plans/stage-6-api.md` section 16), its page read in 8 ms and its shop's in 11 ms. The list has its own index, so other plans' places don't slow it.

## 7. Tests

- `tests/src/pro/campaign-close.test.ts`, over the routes, the partner's page, its messages and the worker: 7, 10, 17, 19, 20, 24 and 30 buyers (F07); a buyer who leaves (F08); a deposit and a full payment (F09); below the minimum; the last payments, answered early, late, never, after the close or with another sum (F13, F15); a worker a quarter of an hour late; money taken back before the close, after it and after the decision, and first heard of once taken back (F10); eight payments asked about at once. Three races on real connections: the close against the shop's cancellation and against the partner's word, in each order, and two workers at one close.
- `tests/src/pro/campaign-admit.test.ts`: a case decided for the buyer after the close, before the decision and after it.
- `tests/src/db/campaign-close.test.ts`: the list, to the millisecond, and what the database refuses by itself.
- `tests/src/uploads/worker.test.ts`: which jobs are taken apart.
- The privacy matrix has a decided plan, with a buyer who counted and one whose money never came.

## 8. What the next slices take from here

- **7b, the purchase:** `allot` takes each kept unit out of the plan's pool. `check_campaign_move` lets a plan give back only what nobody will collect: it changes there.
- **7c, each buyer's money** (done, `docs/plans/stage-6-close-money.md`): a job for each place that counted: the order's final price, what a full payment has above it, the purchase.
- **7d:** what ends such a purchase, and the shop's `result` (M15). The unit of a buyer whose money went back between the close and their purchase is 7b's.
- **9, Studio:** the close's delay, the list and the check on S06.
