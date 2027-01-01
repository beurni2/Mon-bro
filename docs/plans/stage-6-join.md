# Joining a Plan d'offre (`api/st6-join`)

Stage 6's slice 6a (`docs/plans/stage-6-api.md` section 9), by the api thread, over the plans as buyers read them (`docs/plans/stage-6-reads.md`). A buyer reads what joining commits them to, accepts it, and has one place for five minutes while one payment is asked of the partner. What the partner answers comes with the next slices: its page (6b), its word and the place (6c), and leaving (6d). « Paid joins » stays off on `dev` until 7d, so nobody can join there before the close, the refunds and the purchases exist.

## 1. What's added

| What | Who | What it does |
|---|---|---|
| `createCampaignQuote` (`POST /v1/campaigns/{campaign_id}/quotes`) | Someone signed in to the app | What joining would commit them to (B17). It holds nothing |
| `joinCampaign` (`POST /v1/campaigns/{campaign_id}/participations`) | The same | « Payer »: a place for five minutes, with its payment |
| `getMyCampaign`, its `participation` | The same | Their own place in the plan |
| `listMyParticipations` | The same | The running plans they have a place in (B04) |
| `getPaymentAttempt`, its `campaign_id` | The payment's buyer | The plan it's for (B28) |

Migration 0084 adds two tables and rules, and changes nothing existing but the rules named in section 4. No change to the contract.

## 2. What a quote is (T33)

The plan's own terms by their hash, what's paid now, the fees apart (none, T38), the highest price, the price now, what's left at pickup, the networks the partner takes, where and when to collect, and whether the shop is outside the buyer's zones. It's kept for ten minutes, or until the close if that's sooner, for one buyer and one plan. Ten minutes are for reading; the five minutes of FQ25 start at « Payer » alone.

It's refused where joining would be: STATE_CONFLICT for a plan that takes nobody, whatever the reason (A14), and for someone who has a place or a payment that isn't settled; CAMPAIGN_FULL when no place is free now; a missing page for a plan whose shop isn't public (T7).

What nobody used is dropped at the same buyer's next quote for that plan, a minute after it's over, so none goes from under a « Payer » that read it in its last moment. The close drops the rest (`api/st6-close`).

Asking for one waits for nobody who is paying: whoever holds a plan's row leaves its key free (`FOR NO KEY UPDATE`).

## 3. « Payer », in order

Under the locks of T24 (the zones and the switches, shared; the plan; its shop's stock line, file and address, shared), then the policy again at the clock read after them (T1):

1. **They already have a place:** that place and its payment, as they are, with `resumed` (F01). Whatever the request says, from whatever phone, even once the five minutes or the plan are over: they may have paid, and are never told that nothing was taken (T35).
2. **A payment of theirs for this plan isn't settled,** though its place has ended: STATE_CONFLICT, and no second payment.
3. **The plan takes nobody:** not open yet, closed, ended, or stopped; or the partner that's there isn't of the plan's kind (T44). STATE_CONFLICT.
4. **What they accepted** is what this buyer was quoted, for this plan, and still holds. Otherwise QUOTE_STALE: not theirs, used, over, other terms, or no longer true since their zones, the shop's address or the partner's networks changed. Then the highest price, the network, the pickup outside their zones: INVALID_REQUEST names the first that isn't the quote's (T18, A11).
5. **No place is free:** CAMPAIGN_FULL (F02). Fewer pieces than the buyer asked for: STOCK_CONFLICT with how many are left (ADR-095; T24). A place counts while its five minutes run, or once it's paid.
6. **The place,** the paid order at the plan's terms, the payment for the worker to ask the partner for, the event: all in one transaction.

A quote is used once. Someone whose payment failed asks for another one, and reads the terms again.

## 4. What the database holds by itself (0084)

- **One place for a buyer** in a plan, among those that haven't ended, and one place for a quote and for an order.
- **Never more places than the plan has.** It counts them itself under the plan's lock, when one is taken and when one is confirmed. A payment that comes late is confirmed only if a place is free (T35).
- **A place is taken** while the plan is open, by a quote of the same buyer's that still holds, beside an open order at the same terms.
- **It's confirmed once,** when its order is paid and goes on (T34), then **ended once.** One that was paid never ends as one that wasn't.
- **After the close,** only a place whose five minutes went past it can still be confirmed (spec §12; T36, F15). One that ended by then isn't, though there's room: its payment goes back, unless the partner's word of it had reached us within them (ADR-109).
- **A plan's order comes with its place,** at the commit.
- **Money of the plan's own kind (T44):** the order of a plan that says it's a simulation is paid with made-up money alone, and a real plan's with real money alone. Stage 4's rule had only the first half.
- **A plan doesn't end while someone has a place in it,** nor while someone is taking one: its end takes the plan's row too, so it waits for them. Both ends of slice 4c refuse one with buyers: « Annuler le plan » answers STATE_CONFLICT, and the job of the close waits. The slices that give each buyer their money or their purchase replace this: `api/st6-leave` for the cancellation (`docs/plans/stage-6-leave.md`), `api/st6-close` for the close.

## 5. A place as its buyer reads it (B20)

| It reads | When |
|---|---|
| `paying`, until `held_until` | Its five minutes run, the plan is open, and the partner hasn't answered |
| `checking` | They're over, or the plan has closed, and nothing is known (T35). Others may take the place; its buyer is never told that the payment failed. Also while they run, once the partner says it took another sum: a person looks (F13) |
| `confirmed` | The partner's word paid its order (T34) |
| `ended`, with why | It's over |

The payment is said beside it as it stands (Stage 4's words), and the sums paid, owed back and given back come from the journal. A place never says how many others are paying (T9, T10; a refusal says how many pieces are left, above), nor anything of the partner's.

**A plan's three numbers** are its places as they stood at the answer's own time (T1, T37): one taken a moment later doesn't count in it, so they always add up to the places the plan has.

**Whoever has or had a place keeps the plan's page,** even when its shop's page is no longer public (`campaignSeenBy`, in the authorization module; FQ143). For anyone else that plan is a missing page.

## 6. A busy plan (section 12 of the stage's plan, risk 2)

One plan's « Payer » wait for each other, on its row. Measured in a session on 27 December 2026, on a plan of 200 places, with other test suites running beside it: a quote takes 10 ms (95 of 100 within 14), « Payer » 26 ms (34). Then through the server's own six connections (`API_LINK`), as ADR-079 asks: a hundred « Payer » sent at the same instant were all served, the last after 2.4 s; two hundred too, the last after 3.9 s.

That's just inside what a request may wait for a connection, 4 s. Past it, « Payer » answers 503, holds nothing, and the same key sent again is safe (T54). While the two hundred went through, the plan's own page took up to 3.6 s, since everyone shares the six connections. A pilot plan has tens of places, so nothing more is built now. Stage 8 measures it on `dev`, where the machine is smaller, and decides whether paying needs connections of its own.

## 7. Tests

- `tests/src/pro/campaign-join.test.ts`, over the routes: a quote's words and its end; each refusal, in order; a place, its order, its payment and its event; the same place from two phones, two presses, an old quote; the last place, two hundred times, between two buyers (F02); the last millisecond of a quote and of a plan; the five minutes; a shop whose page is no longer public; a payment not settled after its place ended; « Payer » against a cancellation, the close, a switch turned off, and a shop that loses a unit, its permission or its zone, each in turn; a real plan with made-up money, and the other way round; the price as places are paid; the two ends of a plan with a buyer; the plans they're in, page by page.
- `tests/src/db/participations.test.ts`: what the database refuses by itself (section 4).
- The privacy matrix: the two commands for every role, the two buyers' own places and payments planted, each read by its buyer alone.

## 8. What the next slices take from here

- **6b** gives the network the buyer chose to the partner, and an address to open; the place's five minutes end that page.
- **6c** (`docs/plans/stage-6-admit.md`) confirms a place, or ends it, by the partner's word, and takes the plan's lock before the order's.
- **6d** ends one by its buyer, and a plan with places paid by its shop.
