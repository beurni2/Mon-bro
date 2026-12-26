# Stage 4, api slice 5a: payments, on the partner's word

`api/st4-payments`, after `api/st4-journal`. Migration 0059, one route, no change to the contract. Its sources: spec §11, §15, §16, §27, §31; T1, T13, T24, T33 to T35, T38, T40, T41, T44, T54 to T57; F01, F03, F04, F05, F10 and F13, their money; FQ25; ADR-076, ADR-077; `docs/plans/stage-4-api.md` section 7; `docs/plans/stage-4-contract.md` section 1.

Slice 5 of the stage's plan is three: this one moves the money's state; `api/st4-payment-reads` serves what a buyer and Studio read of it; `api/st4-money-script` lets `dev` play it.

## 1. What it gives

| Piece | File |
|---|---|
| Payments, their history, the partner's messages and answers | `db/migrations/0059_payments.sql` |
| A payment's row, its history, and starting one | `services/api/src/money/payments.ts` |
| What the partner's word does to it | `services/api/src/money/payment-word.ts` |
| Asking the partner, and the worker's `payment.follow` | `services/api/src/money/payment-jobs.ts` |
| Keeping its messages, and the worker's `partner.message` | `services/api/src/money/partner-messages.ts` |
| `POST /v1/provider-events/{provider}` | `services/api/src/provider-events.ts` |

Nothing starts a payment yet but the tests: « Payer » is Stage 6's, and `dev`'s script comes with its own slice. Until then `dev` has no partner, and its route answers NOT_FOUND to everyone.

## 2. A payment

- **One instruction to the partner, under one reference of ours,** drawn before the partner is called (T33). It's the operation's key and what the buyer quotes. An order has one payment not settled at a time: another tap, or another phone, finds it.
- **States:** `pending`, `to_verify`, `confirmed`, `failed`, `reversed`. Ten minutes without an outcome (FQ25) will read as `to_verify` by the clock at each read, so no job has to run first (T55): the row keeps `pending`, and the next slice's reads say it.
- **A second debit** the partner makes for one instruction is a payment of its own, which says which it repeats. So is a debit nobody asked for, with no order.
- **Its debit** (`app.debit`, slice 4b) is what the partner took. A payment has one from the moment the partner's word is applied, never before. When a payment is written, the database checks at the commit that it and the journal say the same of its money.

## 3. The partner's word

A message finds its payment by the debit it names, when a payment asked for has it; else by our reference; else by the debit nobody asked for; else by any movement the partner once named for a payment. An answer is about the payment we asked about. The order is locked, then its debits, then the payment (ADR-077), and the clock is read after (T1). Another partner's word, or another environment's, never reaches it.

**First, the money.** A movement of the right kind, shop, currency and reference that moved is recorded at once, whoever says so (T34):

| The partner took | What it becomes |
|---|---|
| The sum asked | `confirmed`: it pays its order, or it's owed back whole when the order no longer waits (T35). Said again, it changes nothing (F03) |
| The sum asked, after its buyer was told it had failed | `confirmed`, and owed back even if the order still waits: they may have paid again |
| Another sum | `to_verify`, `wrong_amount`: posted as what was taken, unexplained (F13) |
| A second time, for the same instruction | A payment of its own, owed back |
| And took it back | The debit is recorded first, then taken back: `reversed` |

**Then the rest, which is its record's to say.** A message that says anything else (a refusal, another shop, a code nobody mapped, or only that something changed) is kept in the history, with the movement it names, and has the record asked. What the record last answers is how the payment stands:

| Its record says | A payment not settled | One already settled |
|---|---|---|
| In progress | `pending` | `to_verify`, `answers_disagree` |
| Refused: that instruction, or every movement the partner ever named for it | `failed` | `failed` stays so; `confirmed` is `to_verify`, `answers_disagree` |
| Refused, but one it had named is missing | `to_verify`, `answers_disagree` | The same |
| A code nobody mapped, or an answer that can't be read | `to_verify`, `unknown_status` | The first, `answers_disagree`; the second changes nothing |
| Another kind, currency or shop than ours | `to_verify`, `mismatch`: nothing is posted, since it isn't the money we asked for | `to_verify`, `answers_disagree` |
| Nothing at all, and the partner never spoke of it | `failed` | `failed` stays so |
| Nothing at all, but it had named a movement, or told us that something changed | `to_verify`, `answers_disagree` | `to_verify`, `answers_disagree` |

- **Its record has two minutes to catch up** with what we sent it, and with the last thing that had it asked. Until then, what it lacks and what it says against money we recorded prove nothing: the payment stays as it is, and is asked about again. What it says of money that may be moving counts at once.
- **What's to be asked is written on the payment** (`ask_since`), and only an answer to a question asked two minutes later clears it. So neither an older answer nor a record a little behind hides a taking back or a second debit.
- **An older word undoes nothing** (F04): « in progress » after the outcome, or « taken » after it was taken back. But a payment that failed has its record asked when a message says that something it never refused is in progress.
- **A payment is never said to have failed on a doubt,** since its buyer may then pay again. A second payment can still start before the record answers about a failure that a message has just made doubtful: if both are taken, the first goes back whole.
- **An answer that comes late** proves no more than a message: something else was heard while the question was out, applied or still waiting for its turn.
- **What we posted is never undone here.** When the record disagrees with it, a person looks, and the server goes on asking. Once it agrees again, the payment is what it was: `confirmed`, or `wrong_amount`. Another sum than asked that the partner corrects later stays posted as it was first taken, for a person.
- **A payment taken back** is posted at once: what the debit still holds covers it, and what's left (`taken_back`) waits for who bears it (slice 9). Its order ends by itself, unless the product was handed over, and a case follows it (`stage-4-disputes.md` section 9): its buyer has their money again. What the partner says of it after that is kept in its history and changes nothing: the day's statement (slice 9) is what finds a difference.
- **A debit first told of without our reference** is a payment nobody asked for, and stays it. When the partner then names it under one of ours, that one is `to_verify`, `mismatch`: nobody pays again, and a person looks. Studio gives that debit back in slice 9, which also ends the payment that named it. Its taking back is posted whichever way it's told.
- **A final price can still be set while a payment is being checked.** Whether the campaign's close waits for it is Stage 6's to decide.
- **Nothing here gives money back.** What's owed is in the journal; slice 6 makes the refunds, those already owed included.

## 4. Asking

- **The first call** is the worker's (`payment.follow`), after the payment is committed, with no transaction open (T24). It's marked as sent before it leaves. A call whose answer was lost is never made again: the server asks what became of it.
- **It then asks by itself,** counting from when the payment was sent, or from the last thing heard that only the record can settle: every 15 seconds for a minute, every minute until ten, every 5 minutes for the next hour, every half hour for a day, then every 6 hours, until there's an outcome. An ended hold stops nothing (T35).
- **What isn't asked about again:** another sum than asked, and a debit nobody asked for, unless something new is heard of it. A second debit still in progress when the first is confirmed is heard of by its own message, or by the day's statement (slice 9).
- **`askPartner`** is that question, for the job here and for « Vérifier le statut » in the next slice: at most once every 15 seconds, whoever asks. Its answer is kept first, then applied.
- **An adapter gives a call up after 20 seconds.** The worker does one job at a time, so a silent partner would hold the others.

## 5. The partner's messages

- **Checked, stored, then answered** (T56). The signature is checked over the body's bytes before anything reads them; a bad one, or a time too far from ours, answers UNAUTHENTICATED, stores nothing and leaves a line in the log that says which of the two, and nothing of the message. A message is stored once by its partner, its environment and its own id, with its job, in one transaction; the same one again answers the same. Another text under the same id is kept too, as another message.
- **Applied by the worker** (`partner.message`). One that can't be read, or that's about nothing of ours, is kept and marked `unread`, for a person. One about a refund, a payout or what a shop gives back waited, marked `later`, for the slices that make them: `api/st4-refunds`, `api/st4-payouts`, `api/st4-paid-decisions`.
- **What doesn't fit our tables can't be read:** the adapter says so (`services/api/src/money/partner.ts`), so no message or answer blocks the worker.
- **The raw text** of each message and answer is kept, and no route reads it (T13, T56). A real partner's may hold its payer's number. How long it's kept, and whether it's redacted, is decided before one is contracted (FQ22, T44).
- **Its limits:** a body of 64 KB at most. How many calls a stranger may make is the pilot's to limit, with the other public routes.

## 6. Tests

On Postgres, with a clock the tests move:

- **`tests/src/money/payments.test.ts`.** Every outcome the simulated partner can play for a collection, from the start to its end, by its messages alone, by asking alone, and by both. F01, F03, F04, F05, F10 and F13, their money halves, by name. On two connections, held at the order's lock so that each goes first in turn: a price against a taking back, a cancellation against a confirmation, a buyer's question against a message; and several at once: four starts, one message told three times, two payments of one order.
- **`tests/src/money/payment-record.test.ts`.** How a payment stands by its record: an answer older than a message, a record that has nothing, had something before, is a little behind or changes its mind; several movements for one instruction; what a message may say; the clock read after the lock; the worker without a partner.
- **`tests/src/money/payment-random.test.ts`.** Forty drawn sequences against a partner that does anything in any order: movements that settle, come twice or are taken back; messages late, repeated, bare or without our reference; a record up to a hundred seconds behind, silent or unreadable for a while; a buyer who presses again and asks. After each step, what a message told of is in our journal or something will ask; in the end, our journal holds what the partner does. `PAYMENT_RUNS=41-400` draws others.
- **`tests/src/money/provider-events.test.ts`.** The route: changed, unsigned, too old, too early, for a partner we don't have, too long, not JSON; nothing stored for these, and no value of a message in the log.
- **`tests/src/db/payments.test.ts`.** What the tables refuse, whoever writes them.
- **The privacy matrix** has the route's row: signed, badly signed, and another partner's, for every role.
- **After every test of the first three,** our books are read: they add up (`wrongInTheBooks`), each debit has its payment, and something will ask about each payment that waits. Where the simulated partner plays, and not a test in its place, what it holds is also what our journal says it holds.
