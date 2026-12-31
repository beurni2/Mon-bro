# Stage 6, api lane: Plans d'offre

Written on 26 December 2026 by the api thread, once Stage 4's server was built. The founder passed Gate B that day at 23:24 UTC. The stage's index is `docs/plans/stage-6.md`.

The founder, 26 December 2026, 10:04 UTC: "once stage 4 concludes, skip stage 5 and start stage 6". The scope is `docs/MILESTONES.md`, Stage 6, "api". Its sources: spec §9 to §14, §18, §19, §26, §27, §30, §31, §36 to §38; ux B15 to B24, M13 to M17, S06, W01; cat §10; ai §10; T1, T6 to T10, T13, T15, T18, T20 to T25, T28, T30 to T45, T54 to T60, T62, T65 to T68, T72, T73; ADR-009, ADR-076, ADR-077; FQ21, FQ25, FQ51, FQ61, FQ67, FQ125 to FQ128, the app lane's FQ131 to FQ139.

**Plan only.** Nothing here is built before this plan merges. The money stays the simulated partner's (T44).

**The exit it works toward** is part of Gate C: a plan published, joined and paid by several buyers, closed once at one final price, each buyer's money right to the franc, and each piece handed over once.

## 1. Where it starts

- **Money is there** (Stage 4). A paid order carries what a buyer pays online: payments, refunds, the shop's share, payouts, statements, cases. ADR-076 made it for this stage: a place makes one. Two things are added to the money's tables: the source `campaign` beside `simulation`, and the address of the partner's page on a payment, which `docs/plans/stage-4-partner.md` left to this stage.
- **The arithmetic is there:** `packages/domain/src/money/campaign.ts` holds the schedule's rules, the price in force, the next step, the close and what's left or given back, as pure functions with property tests.
- **Stock has its place:** `branch_stock.pooled` exists, counted in the balance, and every movement of it is refused today (0011, 0027).
- **The counter is there:** a reservation, its pickup code, the handover, its receipt, the review, the saving (Stage 2).
- **What's missing:** the plan itself, its places, the checkout, the close, the partner's page, S06.

## 2. The rules, and where each is kept

- **One lock decides everything about a plan** (T24, T36): its row. Publishing, holding a place, admitting a payment, cancelling and closing take it first, then read the database's clock (T1). No partner is called under it.
- **A place counts by the partner's word alone** (T34). One function admits a payment to a place, whether the word came by a message, a question or a statement.
- **Three numbers, never mixed** (T37): confirmed, being paid, free. They always add up to the plan's places. The plan's own shop and Studio read the three. Everyone else reads the confirmed ones, the number of places and whether the plan is full for now, since what is being paid at a shop isn't a competitor's to know (T10). One answer says more since ADR-095: a buyer refused because fewer pieces are left than they asked for is told how many are (T24). "Full for now" is stored nowhere.
- **One place for a buyer** (T32): the database holds it, by a unique index on the plan and the buyer among the places that haven't ended.
- **Terms are frozen at publication** (T31, T72): the product, its version, name, photo, condition and warranty; the schedule, the payment model, the dates, the branch and its address. A buyer's order copies what they accepted.
- **A plan ends once** (T36), by its close or by a cancellation: one row that the database refuses to change or to write twice.
- **Interest, prices of the day and private offers stay out** (T28, T66). A plan is shown in Les bons plans, on its shop's page and on its own public page, nowhere else.
- **Who reads what** (T6, T9). Anyone: the public plan. A buyer: the plan and their own place. The shop's people at that branch: the plan, its three numbers and, once it has closed, the purchases to hand over, each by its reference, without a phone; the code is the buyer's to show (T13). Another shop: the public plan. Studio: section 8. That a given person takes part is read by that person, and by Studio from their own payment or case.

## 3. The plan's life

| State | When | What can happen |
|---|---|---|
| `scheduled` | Published, before its opening | It can be cancelled |
| `open` | From the opening to the close, by the server's clock | Joining, paying, cancelling a place, cancelling the plan |
| `verifying` | From the close's instant until the decision, about ten minutes at most (FQ142) | The payments already started are settled. No buyer joins or leaves; the plan can still be cancelled |
| `successful`, `unsuccessful` | Decided, for good | Pickup, or the money goes back |
| `cancelled` | By the shop or by Studio, until the decision (spec §12; FQ143) | All the money goes back, the stock too |

- **A draft stays on the shop's phone** (spec §25's local drafts), as a request's and an offer's do today. The server checks it as often as asked and keeps nothing of it, so the first thing it writes is a published plan. Spec §30's two calls are that check and the publication.
- **`scheduled`, `open` and `verifying` are read from the clock, not written by a job** (T1, T55): a late worker never leaves a closed plan open.
- **Suspended is apart:** Studio stops new places on one plan, or the shop's activity, or the switch « Plans d'offre » does it for more. Whoever holds or has paid a place keeps it, and the close goes on (FQ143). A place that lapsed isn't given back meanwhile. A buyer reads that the plan takes nobody new, never why (A14).

## 4. Publishing

- **Who:** the branch's owner or manager (`publish_offers`). The shop must have the activity `offer_plans` (Studio, S03), a verified payout account (the shop's own, for all its branches; Stage 4, slice 8a), and the switches on. Each missing thing is named, for M13 and for S03 (spec §18). These are spec §2's « settlement identity », « operational readiness » and « paid feature »; the merchant's answer stops saying `not_started`.
- **From what:** an active registration at that branch, new or used, whose variant is published and has an approved photo (T65, T71; cat §10.2). Without a photo, publishing waits (FQ67).
- **What the shop gives:** the places; the smallest number of buyers; two to four prices (FQ131); a deposit or the full price (FQ132); opening, close, an earlier end to cancellations if it wants one; the first and last day of pickup, the last one until the shop closes, on a day it opens (FQ133); the warranty, in months, as an offer has it.
- **What the server answers before publishing:** each problem on its own field, with a stable code, from `scheduleProblems` and the dates' rules (T31). And, for each price, what one piece brings online and at the counter, so the shop sees its least profitable case (spec §10.2). The publication names what was checked by its hash. If the product's name or photo, or the shop's address or hours, changed in between, it's refused and the page checks again: what is published is exactly what the shop read (ai §4.3).
- **The deposit's limits.** Between 20 and 30 % of the lowest price, in steps of 500 F CFA. When no such step falls between the two, the first one above 20 %. Under 1 500 F CFA at the lowest price, the plan is paid in full (FQ132).
- **The stock** (T22, T23). Publishing moves as many units as there are places from the branch's free stock into the plan's pool (the movement `pool`), and refuses when there aren't enough, saying how many are free (A09). A shop can't take units back while the plan runs.
- **A unit found missing or broken** (spec §9): a count or a declared loss takes free units first, then promised ones, which stay promised and uncovered, as today (0028). That must still be recorded when the product was archived meanwhile, which refuses every movement of the shop's today (FQ78): a line that holds a plan's units keeps taking counts and losses (4b), and the archive's preview says how many plans sell the product (2c, 9). While the branch's line has an uncovered unit, its plan takes nobody new. Those who paid keep their place, and after the close the shop says whom it can't supply (section 7).
- **After publishing, nothing changes** (FQ136's default). The shop cancels and publishes again; « Reprendre » fills a new draft on the phone from the old terms.

## 5. Joining and paying

1. **The quote** (T33). `POST /v1/campaigns/{id}/quotes` answers, for this buyer, at this instant: a hash of the plan's terms, which names them, what is paid now, the fees (none in the pilot, and said when there are some), the highest price, the price today, what's left at pickup today and at most, the pickup, the last instant to cancel, and its own end, 10 minutes later. It says whether the branch is outside the buyer's zones, so they accept that pickup once (T18).
2. **« Payer ».** `POST /v1/campaigns/{id}/participations` carries the quote, its hash and the two acceptances, the maximum named in one of them (A11). Under the plan's lock: the plan is open and takes new places, the quote is the buyer's and still true, a place is free, and the buyer has none. Then in one transaction: the place, held five minutes (FQ25), the consent as given, the paid order, its payment, and the job that asks the partner. It answers 202.
3. **Again, or from another phone:** the same place and the same payment come back (F01). While the partner hasn't answered for good, no second one can start, even once the place has lapsed.
4. **The partner's page** (B18). The 202 is given before the partner is asked, so the address isn't in it: the payment's own read gives it, to its buyer alone, as soon as the partner has answered. On `dev` it's a page of ours, served by the API, that says « Simulation : aucun argent réel », shows the amount and offers « Payer », « Refuser » and « Fermer sans répondre ». It's the simulated partner's own page: it writes only in its own tables, and our books learn of it by its signed message (ADR-009, T34). Its address holds a random token. It can be opened again until someone answers; one answer counts, and it ends with the payment. The app is given its address only while the place is held, though: after the five minutes, nobody is sent to pay for a place that may be gone. The page is refused outside `dev`, as the partner's key is.
5. **The payment is confirmed** (F03, F04). Under the plan's lock, then the order's: the plan hasn't closed, the partner's hour is before the close and the place is still held, so it's confirmed and N goes up. The page says « Tu participes ! ».
6. **The payment is refused for good.** The place ends, and trying again takes a new quote.
7. **The five minutes pass** (T35). No job is needed: a place counts as held while its stored end is after now. The payment stays « en cours de vérification », and the app says not to pay twice. A buyer who closed the partner's page without paying can't start again until the partner says that nothing was taken: so the partner is asked for a page that ends with the five minutes and then says so. The simulated one will; whether the real one can is a question for its contract (FQ21). If the money comes while the plan is open and takes new places, with one free, the buyer gets theirs back. Otherwise the place ends and all of the money goes back (F05).
8. **The partner took another sum than asked** (F13). It gives no place: it's a difference, as Stage 4 has it, and that payment stays out of payouts. Two people may match it to the order only while a place can still be given under rule 7, or while it's on the close's roster; after that, the one answer left is to give it back.

**Cancelling a place.** Before the plan's cutoff, under its lock (F06): the place is free at once, the price may go back up, and the money is owed back in the same transaction. With a payment not settled yet, the place goes too, and whatever arrives later is returned.

**The partner takes a payment back,** or a case is decided for the buyer, before the plan's close: the place ends and no longer counts (F10). From the close on, `verifying` included, the place ends and still counts for the others (spec §12), by the partner's own hour: nobody's price moves (`docs/plans/stage-6-close.md` section 2). After the decision: section 7.

## 6. The end of a plan

The job of a plan's close is written when it's published. Each step is one transaction, and each can run again.

1. **The roster.** It says who was in at the close's instant: every confirmed place, and every held place whose five minutes end after the close. It compares stored times, never when someone woke, so nothing that comes late is ever taken for early (T3, F15). Nothing writes it at the close: each place keeps those times for good, and the decision keeps what they say (`docs/plans/stage-6-close.md`). From then on no buyer joins and none leaves.
2. **The check.** The partner is asked at once about each payment not settled. A payment on the roster counts if the partner says it took the money before the close, the sum is right and nothing took it back before the close (F10, F15). A place already confirmed counts even while someone at Mon Bro looks at its payment again: what the partner said stands until its word, or two people, undo it (T34). The check lasts ten minutes from its first question (FQ25), a second or so after the close as a rule, or less when every payment has its answer (FQ142).
3. **The decision,** under the plan's lock alone: N, successful or not, the final price, a reference and an hour of its own, the version of the rules, and for each place whether it counts and why not. What's left at pickup and what comes back follow from the terms and that price. It writes the jobs of steps 4 and 5 and touches no stock and no order.
4. **The units nobody will collect** go back from the pool to free stock (`unpool`), covering first what the line is short of, by one job keyed by the plan: those nobody took when the plan succeeded, all of them when it failed or was cancelled.
5. **Each buyer's money and pickup,** by a job for each order of the plan still open, on the roster or not, keyed by the plan and the place (F11). The order gets its final price and its purchase (section 7), or ends, so that whatever is paid later goes back whole. When the order of a place that counted has already ended, by a case or a payment taken back, its unit goes to free stock instead, by step 4's job, which its end has run again. When the plan failed or was cancelled, this job moves no unit: step 4 did. A crash between two buyers loses nothing and repeats nothing.

- **A cancellation, by the shop or by Studio, is another end of the same kind:** one decision under the plan's lock, with who, when and, from Mon Bro, why, then steps 4 and 5. A shop isn't asked for a reason (M14). It names how many buyers and which whole sum go back before it asks.
- **The hour of the result** is said as expected, about ten minutes after the close, never as a promise (FQ137); the real one is in the decision.
- **The page never waits for step 5:** what's left and what comes back are read from the decision, as « à venir » until the partner confirms (T34, T41).
- **The amounts are the domain's** (T39): at 30 buyers, 10 000 F; a deposit of 3 000 leaves 7 000 at the counter, a full payment gives 5 000 back (F07, F08, F09).
- **A payment the partner shows after the decision** changes neither N nor the price: it goes back whole.

## 7. The pickup (ADR-078)

**A place that counted becomes a reservation of a fourth source, `campaign`.** It holds the product, the branch and the final price as agreed, and what's left to collect. So the code, the counter, the receipt and the review are the ones a shop already knows, and no second counter is built. The other way was a second kind of pickup, with its own code and its own pages. It would double the most delicate thing in the shop.

- **Stock:** its unit moves from the plan's pool to `reserved` (`allot`) in the job that makes it (T22). When the last one has moved, the pool is empty.
- **At the counter** (M17): the server says what was paid online, what is left to collect, or 0 F CFA (T25). The handover records the sale and tells the money's side, so FQ125's 48 hours start.
- **It never lapses by itself.** Money was paid, so a piece not collected by its last day isn't released: a case opens, it can still be handed over (FQ135), and nobody loses a deposit without a person's decision (T43).
- **Its cases are the payment's** (Stage 4, slice 7). Stage 2's two, about a pickup and about a purchase, are refused for this source and lead there: the first cancels a reservation without knowing of its money, and the second doesn't hold the shop's payout (T42). While a buyer's case about the shop is open, the counter doesn't hand the piece over, as for any reservation in dispute (T25); a case opened because nobody came doesn't stop it.
- **What ends it besides a handover.** The shop can't supply (M16, FQ140): all that is left of the buyer's money goes back, never more than was paid (F12), and the final price stays. A case decided for the buyer does the same, and so does the partner's word when it takes the payment back. Each ends the buyer's place, which closes the counter at once on every page; a job then frees the unit, unless it was handed over, as Stage 4's recovery does (`docs/plans/stage-6-purchase-ends.md`). If that happens before step 5 made the purchase, there is none to end, and step 5 frees the unit.
- **Savings** (T45, A13): a purchase from a plan may prove a saving as any other, on its final price. The difference given back is never one, and a refund corrects the record once: money comes back of a product returned or never received, so that purchase saved nothing, whether a deposit or the whole was given back. The contract says what was given back and when (`refunded_xof`, `corrected_at`), and what was paid stays as it was.

## 8. What the contract says, for the lanes

**Every amount comes from the server** (T38): the price today, the maximum, the lowest; for each price, from how many buyers to how many, and which one is current; how many buyers are missing for the next price, and that price, or nothing at the lowest; what is paid now, a deposit or the whole; what is left at pickup at today's price and at most; for the shop, what a piece brings at the lowest price, online and at the counter; at the close, the final price and the two totals, empty before.

**For the app**
- The partner's page: an address to open, given by the payment's read (section 5).
- An open page: nothing is pushed to it; it reads again every 30 seconds.
- A buyer's place: in the plan's own answer, with where its payment stands, so a place that ended while the partner hasn't answered still says not to pay again (T35). `GET /v1/me/participations` lists the places whose plan is running. Once a plan has succeeded, the pickup is among the purchases Stage 2 lists.
- The list: the fields its lines need, « full for now » and « suspended » each apart from the state, no plan that has ended. « Suspended » is one answer for every cause: Studio, a switch, paid joins off, a unit found missing. So nobody reads a shop's stock, or its trouble, in a plan (T10, A14). A plan outside the buyer's zones names its zone.
- The limits of FQ131 to FQ133: sent with whether the shop can publish, so changing one changes no app.
- An earlier end to cancellations: possible for the shop, shown to the buyer, fixed once published; the close by default.
- A refund: « à venir » from the decision until the partner is asked, then Stage 4's words; late after 24 hours (FQ126).
- « Les conditions du plan »: ai §10.3's explanation keys with their amounts and dates, from the plan's own terms, no model involved (T73).
- A shop's page gives its open plans (B31), and its money page those that run (M18).

**For the web**
- W01: the public plan, by a public reference of its own, `pl_` and random letters, as a shop's. It tells nothing of the others (T7). It carries the shop's public reference, the pickup's address and landmark, the approved photo or none, the condition, the warranty, `simulated`, the amount left at pickup at most, the expected hour of the price or the real one, and `server_time`. The shop's public page gives its open plans, so « Aucun Plan d’offre actif » stops being said to everyone.
- S06: the plan, its three numbers, its stock, its close (N, the price or the failure, both hours, how many counted, and how many didn't by reason: paid too late, refused, cancelled, taken back, no answer), then how many pieces were handed over, wait, weren't supplied or weren't collected. No buyer. Administration, support and finance read it.
- What administration does there, each previewed then confirmed with a reason under one key: stop the new places of one plan, let them start again, cancel the plan (FQ143). A shop's activity and the switch stay where they are.
- S03: what a shop still lacks before it can publish.
- A word added to a closed list Studio already reads (an order's source, a refund's reason) is told to the web lane before it merges. One will come: the app says « Annulé par la boutique » for a refund's `seller_cancelled`, so a plan that Mon Bro cancels needs a reason of its own.

## 9. The slices, in order

| # | Branch | What | Tests | On `dev` it serves |
|---|---|---|---|---|
| 1 | `api/st6-plan` | This plan, the index, ADR-078, ADR-079, the questions; Gate B's record | | |
| 2a | `api/st6-contract-buyer` | Contract, part 1: the list, the plan, the quote, the place, cancelling it, the outcome, the public plan, a shop's open plans | | (the mock) B15 to B21, B31, W01 |
| 2b | `api/st6-contract-shop` | Contract, part 2: whether the shop may, a draft's check, publishing, progress, cancelling, the purchases, the counter's amounts, M18's running plans | | (the mock) M13 to M18, B23 |
| 2c | `api/st6-contract-studio` | Contract, part 3: S06 and its three acts, the close's delay; a payment's plan (S07, S09) and an archived product's plans (S02); the cases and the payments to check of one plan | | (the mock) S06 |
| 3 | `api/st6-pool` | 0079: the plan's pool in the stock's ledger, a unit found missing in it included | A09 | Nothing to see |
| 4a | `api/st6-checks` | The rules of a plan's terms and dates; a draft's check; whether the shop may publish | T31's refusals | M13, but for its last button |
| 4b | `api/st6-publish` | The plan's tables; publishing, the snapshot, the shop's own reads; the plan's three movements and their source in the contract, once the app reads them; a product archived while a plan holds units of it. Its switch stays off on `dev` until 4c | CAT-08 | |
| 4c | `api/st6-end` | 0081 (`docs/plans/stage-6-end.md`): the end of a plan nobody has joined: its cancellation, its close, its units back; M18's running plans | F07's failure, with nobody | M13, M14, M18's line |
| 5 | `api/st6-plans-read` | No migration (`docs/plans/stage-6-reads.md`): the list, the plan, its conditions, the public plan, a shop's open plans; suspension | A14's reads | B15, B16, B31, W01 |
| 6a | `api/st6-join` | The quote, the acceptances, the place and its payment (`docs/plans/stage-6-join.md`). « Paid joins » stays off on `dev` until 7d | F01, F02, A11 | B17's quote |
| 6b | `api/st6-partner-page` | The page's address, and the simulated partner's page (`docs/plans/stage-6-partner-page.md`) | | B18 |
| 6c | `api/st6-admit` | The partner's word and the place; late money; one taken back, or a case decided, before the end; another sum (`docs/plans/stage-6-admit.md`) | F03 to F05, F10's first half, F13's admission, P07, CAT-11 | |
| 6d | `api/st6-leave` | Cancelling a place; a plan cancelled with places paid, by the shop (`docs/plans/stage-6-leave.md`) | F06 | |
| 7a | `api/st6-close` | The roster, the check, the decision; payments followed several at once (`docs/plans/stage-6-close.md`) | F07, F08, F10's price, F15 | |
| 7b | `api/st6-purchase` | The fourth source in the database and in every read of a reservation; the movement `allot`, from the plan's pool to the buyer's reservation, while the line is short of units too; an archived product still takes a loss while a buyer waits for a unit of it; the counter refused such a purchase until 8a (`docs/plans/stage-6-purchase.md`) | T22, T23; a plan that succeeds with one unit uncovered | B23, B24, M12, M16 |
| 7c | `api/st6-close-money` | Each buyer's final price, what's above it back, and their purchase, in one transaction by the worker's `campaign.place` (`docs/plans/stage-6-close-money.md`) | F09, F11, F16's plan half | |
| 7d | `api/st6-purchase-ends` | What ends a purchase with its money: a case's decision, a payment taken back; its cases | F10's second half, F14's plan half | B17 to B21, B23, B28, M15 |
| 8a | `api/st6-counter` | The counter with a deposit or a full payment, the receipt, FQ125's hours (`docs/plans/stage-6-counter.md`) | A10 for a plan's purchase | B24, M16, M17 |
| 8b | `api/st6-not-supplied` | A piece the shop can't supply (`docs/plans/stage-6-not-supplied.md`), and what a plan saved its buyer (`docs/plans/stage-6-savings.md`) | F12, A13 | M16, B27 |
| 9 | `api/st6-studio` | S06, its three acts, the close's delay; the refund's word when Mon Bro cancels; a payment's plan, an archived product's plans, and the cases and payments to check of one plan (`docs/plans/stage-6-studio.md`) | FQ143 | S06 |
| 9b | `api/st6-purchase-cases` | Mon Bro's own cases for a piece nobody collected, or that the shop can't supply (`docs/plans/stage-6-purchase-cases.md`) | FQ135, FQ140 | S07, M19 |
| 10 | `api/st6-guided-terms` | Guided terms for a plan (ai §10.1), evaluated before its switch | ai's gate | M13 |
| 11 | `api/st6-dev-plans` | Three acts of the script `money` that fill a plan on `dev` with sample buyers, for the tries (`docs/plans/stage-6-sample-buyers.md`) | | All of it |

- The contract goes first, so the app and web lanes build on the mock from the start. 2a and 2b come before slice 3; 2c can follow 4c.
- **Two switches keep `dev` honest while it's built:** no plan can be published there before one can end, and none joined before a buyer's money and purchase can follow the close.
- « Paid joins » is turned on, on `dev` only, by the founder's own yes after 7d, for their own account; everything before is tested without it.

## 10. Locks (ADR-079)

T24 already puts the campaign before the request, the stock and, by ADR-077, the money. Added: a plan's version, prices, quotes, places and end belong to it, and are written only under its row's lock, so they need no place of their own. Whatever a command then takes comes in T24's order as it stands: the plan, the variant, the registration, the branch's stock and pool, the reservation, the purchase and its code, the merchant and its verification, the paid order and its money. A support case comes before all of them.

| Path | What it locks, in order |
|---|---|
| Publishing | plan, variant (shared), registration (shared), stock line, verification (shared) |
| Joining | plan, stock line (shared: is a unit uncovered? none moves), verification (shared), order, payment |
| The partner's word on a payment, a lapsed place given back included | plan, order, debit, payment. Whether the plan takes new buyers is read, not locked: a unit found missing, or a shop suspended, at that very moment comes before or after it |
| Cancelling a place | plan, order and its money |
| The decision; a cancellation of the plan | plan |
| The units nobody will collect | plan (shared), variant (shared), stock line |
| Each buyer's job after the end | plan (shared), variant (shared), stock line, reservation, order and its money |
| The handover | variant (shared), stock line, reservation, purchase, code, order and its money |
| The shop can't supply; a case decided for the buyer; a payment taken back; before the plan's end or after | (case,) plan, order and its money. Then a job, for a purchase already made: variant (shared), stock line, reservation, code |

**One thing changes in Stage 4's code:** the partner's word locks the order first today. For an order of a plan, it reads which plan without a lock, locks the plan, then the order. A place names its order for good, so nothing read before the lock can have moved. The same goes for whatever else applies a word to a payment (`lockCase`): a question's answer, a statement's line, a difference settled by two people. A refund's word and a payout need no plan. A test runs each path against a close, both ways round.

## 11. Privacy and tests

- **The matrix** gains the plan's operations in each state, for every caller, and « a buyer who takes part », « one who left » and « a shop whose plan it is ». The scanner plants a buyer's name, phone, zone and reference in each plan, and looks for them in the public page, the shop's reads and S06. The partner's address is looked for everywhere but in its buyer's own payment.
- **Races,** on a real database: two phones of one buyer; two buyers and one place, 200 times; a payment that lands with the lapse, with a cancellation, with the close; two workers at one close; a cancellation of the plan against its decision; publishing against an ordinary reservation of the last unit.
- **Crashes:** the worker stopped after each step of section 6, then started again.
- **Money:** property tests over any schedule, any N and any order of events: places add up, the journal balances, nobody gets back more than they paid, one final price for all, no order of an ended plan stays open.
- **The clock:** each instant at the microsecond before, at and after: the opening, the cutoff, the place's end, the close, the check's end. And a worker that wakes eleven minutes late.
- **The decision with 1 000 places** within its budget, since it runs under one lock (spec §33).
- **The acceptance tests** of section 9 carry their names in the suites.

## 12. Risks

1. **The two directions of locks** (section 10). It's the part most likely to go wrong, so ADR-079 comes with this plan and slice 6c starts by moving Stage 4's paths onto the new order, without any other change.
2. **A busy plan is one row.** Two hundred people pressing « Payer » in a minute wait for each other. Slice 6a measures it on a real database, before the rest is built on it, and Stage 8's load test on `dev` measures it again.
3. **The check may not fit in ten minutes.** The worker does one job at a time and waits up to 20 seconds for each of the partner's answers, so thirty silent payments fill the window, and two plans can close at the same hour. Slice 7a asks about several payments side by side and measures it with a silent partner.
4. **The partner's hour decides at the close,** not ours: a partner that gives none can't have a payment admitted after the close. It's written among the questions for the real partner (FQ21).
5. **What `dev` can show.** `dev` has a few test accounts, and a plan with 30 buyers needs 30. Slice 11 makes sample buyers, named as samples, whose money is simulated; the founder's own yes comes before it runs.

## 13. For the founder

- **FQ140. Who can say « Je ne peux pas fournir ».** Default: the owner or the manager, for one buyer at a time, with a reason. The money goes back at once, without waiting for Studio; Studio sees each one.
- **FQ141. How many places a plan can have.** Default: 2 to 1 000.
- **FQ142. When a plan's price is set, after its close.** Default: as soon as every payment has its answer, and about ten minutes after the close at the latest.
- **FQ143. A shop that Studio restricts while its plan is open.** Default: no new place, those paid keep theirs, the close goes on and the payouts wait (T42). Studio can cancel the plan, and everyone's money goes back.
- FQ131 to FQ139 are asked by the app lane, a paid piece nobody collects (FQ135) and no plan in Le Prix du Jour's alerts (FQ139) among them.
- Their own yes, later, each on its card: « Paid joins » on `dev`, the sample buyers, the evaluation of guided terms.

## 14. What this plan doesn't build

Plans d'achat, linked proposals and the sharing of a buying plan (Stage 7); the pushes and links (Stage 5); a waiting list; more than one unit for a buyer; changing a published plan; a shop's paid placement; a real partner (FQ21); a no-show's penalty (FQ22, counsel).

## 15. Review

One fresh subagent read the first draft of this plan, the two decisions and the four questions against the specifications, the invariants, the app lane's plan and Stage 4's code on 26 December 2026 (23:25 to 23:30 UTC): 6 must-fix, 8 should-fix, 3 small, all fixed or answered. It then read the corrected text (23:35 to 23:39 UTC): one must-fix, the units of a plan that failed, three should-fix and two small, all fixed.
- **What was wrong:** a worker that wakes late could have let in a payment made after the close (now section 6, step 1); the units nobody took went back inside the decision, against its own lock; two paths that could have waited for each other once a case ended a purchase (now the table of section 10); slices in an order that would have left plans on `dev` with no end, and buyers with no purchase; a shop said to read the pickup code.
- **What was missing:** another sum than asked, and orders with no place; a cancellation with a thousand paid places; Studio's own cancellation; which cases a plan's purchase has; the shop's open plans on its page.

Writing the contract's shop part changed two things afterwards (27 December, 00:30 UTC). A draft isn't kept on the server any more: the specification asks for local drafts, requests and offers already work so, and a table, a version and a cleaning job go. And section 6 now says what becomes, at the close, of a confirmed place whose payment is looked at again.

## 16. What a full plan costs, measured

On 28 December 2026, on `main` at `6346a05`, by hand and not by a test: one plan of 400 buyers and two of 1 000, the most a plan takes (FQ141), then two of 1 000 that their shop cancels. The API and Postgres were in one session, with no network between them; requests went one at a time, and so did the worker's jobs, while the real worker does thirteen side by side (`services/api/src/worker-loop.ts`). So the figures say how the work grows with the buyers. They don't say what `dev` answers.

| What | 400 buyers | 1 000 buyers |
|---|---|---|
| A quote and « Payer », for the first twenty buyers, then for the last twenty | 121 ms, then 114 ms | 75 to 99 ms, then 66 to 95 ms |
| The decision at the close, one transaction under the plan's lock | 83 ms | 105 to 125 ms |
| Each buyer's final price, change and purchase (`campaign.place`) | 48 ms each | 33 to 35 ms each, 34 to 36 s for all |
| The plan's page for its shop, for Studio, for a buyer | 32, 44 and 74 ms | 21, 34 and 63 ms |
| The shop's reservations and purchases, a page of each | 71 and 60 ms | 71 and 55 to 103 ms |
| The shop's money, nothing collected yet | 99 to 214 ms | 162 to 260 ms |
| Studio's money at a glance | 128 to 254 ms | 179 to 283 ms |
| A handover at the counter | 55 ms | 35 to 48 ms |
| All the sales' payouts prepared, 200 sales at most in each | 1.0 s | 2.6 s |
| Those payouts sent, in one press | 0.2 s for two | 0.5 s for five |
| Each payout, asked of the partner, then its answer kept | 0.45 s, then 0.41 s | 0.42 s, then 0.38 s |
| « Annuler le plan », everyone having paid | | 72 to 109 ms |
| After it: a place ended, its refund asked of the partner, then the answer kept | | 25 to 33 ms, 36 to 49 ms, 51 to 52 ms |

- **Nothing had to change.** No figure grew faster than the number of buyers, and each question is inside its limit (`docs/plans/stage-4-database-limits.md`): 8 seconds for a request, 60 for the worker. Spec §33 sets no time for a close. Its 600 ms for the pages people browse is a p95 under the pilot's load, on `dev`: a single read here is well under it, which doesn't prove it.
- **A thousand buyers' money goes back** in about two minutes of the worker's own time, one job after the other (112 and 134 s), beside what the partner takes to answer. The decision itself is in one answer to the shop, and every page says it at once.
- **After the close, every page says the final price at once,** with the decision. A purchase follows for one buyer after the other: the last of 1 000 has it about 35 seconds later. The worker's other ordinary jobs wait behind them meanwhile, a reservation past its time among them; its hour is read from the clock, so no page is wrong while it waits (T2, T24).
- **Whole tables.** On a plan of 12 buyers, with Postgres told to avoid reading a table from end to end, no read of a buyer's, a shop's or the counter's needed to. The payouts weren't in that pass. Studio's money at a glance does it, over the partner's messages, its statements and the differences, and it works out every shop's sales not yet paid out.
- **For Stage 8's load test on `dev`:**
    - « Payer » pressed by many at the same instant: 200 at once took 3.9 s of the 4 allowed (`docs/plans/stage-6-join.md` section 6);
    - the shop's money, which costs 0.1 to 0.2 ms more for each sale not yet paid out;
    - Studio's money at a glance, over a year of messages and every shop's sales;
    - the payouts of a branch, prepared in one job however many its sales are;
    - `app.paid_order (paid_by)`, which has no index and which the corrections of a payment and of a refund read.
