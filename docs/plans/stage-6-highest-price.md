# Stage 6: a plan's highest price is the one at its minimum of buyers

Api lane. The founder's redesign of Les bons plans, 29 December 2026: with a minimum of three buyers and a price for one or two, « those conditions contradict each other », so « I have retained the three-buyer minimum and shown 14,000 F as the highest possible successful campaign price ». Sources: that message; the founder's « Yes, 14 000 in that example » of the same day, on plans paid in full; spec §10.1 to §13; T28, T31, T33, T36, T38, T39, T59; FQ131; ADR-085. One migration, `0104_highest_price.sql`. The screens are the app lane's, the public page and Studio the web lane's.

## The rule, on the founder's own plan

Ten places, a minimum of three; published with 15 000 F CFA from one buyer, 14 000 from three, 13 000 from seven, 12 500 at ten.

| | Before | Now |
|---|---|---|
| The most a buyer pays | 15 000 | **14 000** |
| The steps shown | 1 to 2, 3 to 6, 7 to 9, 10 | **3 to 6, 7 to 9, 10** |
| The price shown with nobody in | 15 000 | **14 000** |
| The next price with nobody in | 14 000, three buyers away | **13 000, seven away**; the minimum is said apart |
| Paid online, when such a plan is paid in full | 15 000 | **14 000** |
| Final prices at 3, 7 and 10 buyers | 14 000, 13 000, 12 500 | the same |

With one or two buyers the plan fails and everyone gets their money back, so no one ever pays 15 000. A shop writes such a plan with 14 000 as its first price, then 13 000 from seven and 12 500 at ten.

## What the server does

| What | Where |
|---|---|
| Refuses a draft with a price, after the first, for no more buyers than the minimum: `too_low` on its row, `least` one more than the minimum. The minimum is at most the places less one, so that a second price is left (FQ131), and there are no more prices than the places above it leave room for | `judged` (`services/api/src/campaign-terms.ts`) |
| The prices a success can end at, from the minimum; the maximum is the first of them, and the price now while the minimum isn't reached | `attainable`, `maximumPrice`, `provisionalPrice`, `nextTier` (`packages/domain/src/money/campaign.ts`) |
| The same numbers worked out apart, by asking every count a success can close at | `packages/domain/src/independent.py` |
| A plan's line and page, for buyers, its shop and Studio; `lowest_xof` on the line as well | `services/api/src/campaign-view.ts` |
| What a draft's piece brings at each price the plan can end at. Nothing is said of it until the minimum is right too, since the prices start there | `judged` |
| An order's maximum is the one its buyer accepted in the quote | `consentOf` (`services/api/src/campaign-join.ts`) |
| The database takes a quote that names the price at the minimum, or the first one as before | `app.price_at`, `app.check_campaign_quote` (0104) |

The database doesn't refuse a plan by the new rule: the server that runs while this is deployed may still publish one, and those published before stand.

## What was there before

- **A plan published for a deposit** with a price for fewer buyers than its minimum, as the founder's, says the new maximum at once, under the same terms' hash: that price was never anyone's to pay, and its deposit and its final prices don't change. Orders already open keep the maximum their buyers accepted.
- **A plan paid in full published before** collects its first price from everyone. Where that's above the price at its minimum, it stays its maximum, with its steps from one buyer: its page says what its buyers pay. Where it isn't, its steps start at the minimum like any other's.
- **While the new server takes over,** a quote the older one gave just before is still good for its ten minutes, at the maximum it named: the database takes both (T59). The other way round, on the founder's kind of plan, « Payer » on a new server's quote that reaches the older one fails with nothing taken, and the next quote is good. That's true for the moment both run, and after a return to the older server for ten minutes.
- **A draft checked before** is checked again when its shop publishes it: what a buyer reads may have changed, so its hash has too.
- **Later,** once no plan from before takes buyers, `app.check_campaign_quote` may ask for the price at the minimum alone.

## Order

After the website's and Studio's (PR #548) and the app's (PR #549), on `main` since: they accept steps from one buyer or from the minimum, one or more. The shop's form has its own words for the two new refusals: « Il en faut plus que 3, votre minimum. Jusque-là, seul votre premier prix compte », since following « Il faut au moins 4 » would have kept 15 000 as the founder's price and asked 14 000 of four buyers; and how many prices the minimum leaves room for. The redesign (ADR-086) then says the first price « à partir » of the minimum, and « Refaire un plan avec ces prix » leaves out an older plan's prices that nobody could pay.

## The tests

- `packages/domain/src/money/money.test.ts`: the founder's plan; a minimum inside a step, in the last one, or of one buyer; over random schedules, that the maximum is the highest price a success ends at. The specification's own figures for a fan paid in full (15 000, and 5 000 back at thirty) stay under test at a minimum of nine, where they're still true.
- `packages/domain/src/independent.test.ts`: 402 schedules at every count, against the Python.
- `services/api/src/campaign-terms.test.ts`: the founder's draft refused at each minimum that leaves a price nobody could pay, and taken as the founder kept it; the minimum's own bound; what a draft collects and brings.
- `tests/src/db/campaigns.test.ts` and `participations.test.ts`: `app.price_at` against the domain at each count; what the database takes and refuses of a quote.
- `tests/src/pro/campaign-reads.test.ts`: the founder's plan on its page and its line, 15 000 nowhere in either (since ADR-087, as its starting price alone); a plan paid in full from before.
- `tests/src/pro/campaign-join.test.ts`: a quote from before, accepted at the maximum it named.
- `tests/src/pro/campaign-close.test.ts`: a plan paid in full that ends at its highest price gives nothing back, and one step lower gives back the difference; one from before is joined, closed and settled at its own terms; one that fails gives all of it back.
