# Stage 2, after slice 8: what's new on a request (`api/st2-request-news`)

B08 / Nouvelle offre (handoff 3's part 1, F21) tells a new offer and a new message apart on a request's card: "1 nouvelle offre / Wend Électronique · Pissy", "1 nouveau message / Maison Awa · Gounghin", "Ouvrir le nouveau message". The API said only how many offers a request has. Sources: spec §3 (Recherches: "unread offers"); ux B08 ("Distinguish '2 offres' from a new match or a message"); T1, T7, T8, T9, T13, T54, T66. The shapes were agreed with the app lane on 2026-12-23.

## 1. The contract

**`IntentSummary.news`** (`listMyIntents`), optional, absent when nothing is new:

- `offers`: `count`, the offers the buyer could reserve now at a version they haven't had; `revised`, how many of those they had in an earlier version, for "1 offre modifiée"; `branch`, when one branch sent them all.
- `messages`: `count`, the shops' messages they haven't had, without those Studio hid; `branch` and `thread_id`, when they are all in one thread.

| What happened | It reads |
|---|---|
| An offer sent | new |
| Its shop revised it after the buyer had it | new, and revised |
| It was above the budget, and its shop lowered it or the buyer raised the budget | new, not revised: it was never on the buyer's page (T8) |
| Withdrawn, declined, expired, to reconfirm, or its registration no longer behind it | not counted: there's nothing to reserve |
| The request reserved, closed, expired, fulfilled or removed | no offer counted; messages still are |

**`markIntentSeen`**, `POST /v1/intents/{intent_id}/seen`, with an `Idempotency-Key`: the buyer's app names what was on the page, `{ offers?: [{ offer_id, version }], message_id? }`, one of the two at least. `message_id` is the newest of the shop's messages shown in a thread, and marks the thread up to it, every older one with it; one of the buyer's own marks nothing, since a page can show it before a shop's earlier message. It answers 201 with the request's `news`, read once the marks are kept. The same key again marks nothing more, and reads `news` anew: the answer first given isn't stored, since a retry could otherwise name a shop whose offer has gone above the budget since (T8), as `finishBuyerOffer` leaves such a version out.

- **Named, not timed.** A time (`as_of`) would miss an offer sent in the same instant as the page, or swallow one committed just after it was read. What was on the page has no such gap, and the phone's clock decides nothing (T1).
- **A command, not a read that marks.** A page fetched ahead or kept offline would mark offers nobody looked at, and a GET writes nothing here.
- **It never says what it left out.** An offer above the budget, one on another request, an unknown id and a version the offer doesn't have are left out alike (T7, T8), so a page kept too long gets no error either. An offer is marked only while its current total is within the budget, whichever version is named: checked on the version named instead, a guessed older one would come back « revised » or not, and so tell whether it was above.
- **Shops are never told.** No shop's answer, event or log says that its offer or message was read (T9). No outbox event: nothing consumes one, and it would say it.

## 2. The tables (`db/migrations/0048_request_news.sql`, expansion only)

- `app.offer_seen`: an offer and the version last on its buyer's page. No row for one never shown.
- `app.thread_seen`: a thread and the time of the newest message that was on the buyer's page.

One row each, since an offer and a thread have one buyer. In T24's order, the marks of offers come after the thread message, by id, then the thread's (ADR-068); `markIntentSeen` alone takes them. A mark only moves forward: the command keeps the later one, and a trigger refuses anything else, so two phones or a page sent late can't undo each other.

**One gap, accepted:** a thread's mark is a message's time, so when two of a shop's staff write at once, each send still in progress, and the earlier of the two commits second, a page read between the two commits marks both. The message is in the thread all the same; only its count is missed.

On the day it goes live, every offer and message a buyer has reads as new until their app marks it. An app that never sends the command never draws `news` either (the app lane ships both together).

## 3. The code

`services/api/src/news.ts`: `newsOf`, one statement for what the marks and the budget leave on the requests active now, then those offers' own states (`buyerState`, as every read of them), then one statement for the messages; `markIntentSeen`. `listMyIntents` adds `news` to its page of at most 100 requests (20 unless asked). The predicate comes last (`stillAnswering`), for the offers that everything else leaves active: one call for each shop and request, and one for each offer sent as an alternative, one after another as in every read of offers. So the work grows with the offers not yet marked on the page's active requests, and falls to nothing once they are.

## 4. Tests first

- `tests/src/requests/news.test.ts`: one branch and two; a read marks nothing; revised, and an older mark sent again; none withdrawn, paused, declined, to reconfirm, past its validity, or on a reserved, expired or fulfilled request; two offers of one shop; above the budget, then within it either way, and a guessed older version; two phones' marks at once; the same offer named twice; a repeat after an offer went above the budget; a removed request; the buyer's own and hidden messages, a closed request, a mark up to a message; anyone else NOT_FOUND exactly as for a missing request; the key's replay and mismatch; the shop's three answers the same to the byte before and after.
- `tests/src/db/offers.test.ts` and `threads.test.ts`: the tables' shapes, and that a mark only moves forward.
- `tests/src/privacy/matrix.ts` `markIntentSeen` for every role, naming an offer above the budget and another request's; the scanner's own copy of the whitelist.
