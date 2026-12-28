# The partner's page (`api/st6-partner-page`)

Stage 6's slice 6b (`docs/plans/stage-6-api.md` sections 5 and 9), by the api thread, over the places of 6a (`docs/plans/stage-6-join.md`). Once a buyer has pressed « Payer », the partner gives a page where they confirm with their own operator (B18). The server hands its address to that buyer alone, while their place is held. On `dev` the page is the simulated partner's, and says so. What the partner's word then does to the place is the next slice's (6c). « Paid joins » stays off on `dev` until 7d.

## 1. What's added

| What | Where |
|---|---|
| `getPaymentAttempt` and `checkPaymentAttempt` give `pay_url`, already in the contract | `services/api/src/money/payment-reads.ts` |
| The partner is asked for a payment that ends with the place's time, on the network its buyer chose | `services/api/src/money/payment-jobs.ts`, `partner.ts` |
| The address the partner gives is kept on the payment | migration 0085, `app.payment.pay_url` |
| The simulated partner's pages: its own table, what an answer there does, and the page itself | `db/dev/simulated_pages.sql`, `services/api/src/money/simulated-partner.ts`, `simulated-page.ts` |
| `ops money` makes that table where the partner's books lack it | `tools/ops/src/run.ts` |

## 2. What's asked of the partner

An instruction for a place carries two more facts: the network, and until when it may be paid. That's the end of the five minutes (FQ25), or the plan's close when it comes first (T3). After that the partner takes nothing but what the buyer answered before, and says so. **Whether the contracted partner can is a question for its contract (FQ21).** One that can't would leave a buyer who closed its page unable to try again until it says what became of the payment (T35).

**An instruction that would arrive too late doesn't leave.** If the worker was stopped for five minutes, the place's time is over: nothing is asked, the payment has failed, and nothing was taken. Before this slice it would have asked for money for a place that may be gone.

The script `money` starts payments that are for no place. They go as before: no page, and the outcome decided beforehand happens by itself.

## 3. Who gets the address, and until when

The payment's own read gives it, to its buyer alone, while all of this is true: the payment is `pending`, so the place isn't confirmed; the place isn't over; the five minutes run, and the plan hasn't closed. The same clock decides as for the place itself (T1), so it's there exactly while the place reads `paying`. It's in no list, no other answer, no log and no Studio read. Our record of the partner's answers has it as evidence (`app.partner_answer`, T56), which no route reads. The privacy matrix plants two: one still open, which only its buyer reads, and one already answered, which nobody does.

It's absent for a moment after « Payer », until the worker has asked (the 202 is given before that). The app reads the payment again until it's there.

It's the last address the partner gave. An adapter lets only an HTTPS address through, with no name or password in it (`isPageAddress`); an answer with any other can't be read, and a person looks (T56).

## 4. The simulated partner's page

It stands for another company's page, so it isn't in our contract, has none of Mon Bro's brand, and asks nobody who they are: its address holds 32 random bytes, and whoever has it may answer. It reads and writes the partner's own tables alone. Our books hear of an answer by the partner's signed message, or when its record is asked (T34).

So its four routes have no row in the privacy matrix, whose rows are the contract's operations played as each role. `services/api/src/app.test.ts` holds that a server with this partner serves the contract's routes and exactly these four, and one without it the contract's alone.

- **It says « Simulation — aucun argent réel » first,** in every state (T44), then the sum, the network, our reference and the last minute to answer. It names no shop and no buyer.
- **« Payer »** does what the tests decided for that payment beforehand (`simulated_play`), or succeeds 20 seconds later. On `dev` it always succeeds: a page is made about a second after « Payer » in the app, before anyone could name its payment. If the founder's tries need F03, F04, F05 or F13 by hand, slice 11 gives `ops money` an act for it. **« Refuser »** takes nothing. **« Fermer sans répondre »** does nothing, and leads back while there's time.
- **One answer counts,** and it can be opened again until there's one. Answered or over, it says which, and takes no other.
- **Unanswered, its debit is in progress; at its end it's refused,** and nothing was ever taken. A question that arrives while someone is answering waits for them, so the two never disagree about the last instant.
- **It runs no script and loads nothing.** Its address goes to nobody else by a link or a search engine. It fits a 320-point screen at 200% text, with targets of 48 points.
- **It's refused outside `dev`,** as the partner's key and its tables are: the API serves it only where that partner is.

Its table is made apart from the partner's other books, which `dev` has since Stage 4: `ops money` with no act adds it there once this is deployed. Until then every payment goes as today, and one for a place can't be asked for; nobody can join before 7d anyway. Once `dev` has it, the check that it's there (`simulatedPagesPresent`) has no more use, and a later slice drops it.

A server without an HTTPS address of its own, on a developer's machine, gives no page: the payment then goes as one of the script's.

## 5. Tests

- `tests/src/money/simulated-page.test.ts`: a payment for a place moves nothing by itself; its end; « Payer », « Refuser », pressed twice, by eight at once, at the last instant and while the record is asked; each outcome decided beforehand; what the table refuses; books without pages. And over HTTP: what the page shows, its headers, its missing address, and a log without its token.
- `tests/src/pro/campaign-page.test.ts`: from « Payer » to the page: who reads its address, and until when; the plan that closes first; the partner's answer; the worker that comes too late.
- `tests/src/money/simulated-partner.test.ts`: the answers no adapter lets through. `tests/src/money/script.test.ts`: `ops money` on books made before.
- The privacy matrix, with the two addresses planted.

## 6. What the next slices take from here

- **6c** (`docs/plans/stage-6-admit.md`) ends the place whose payment failed, by the partner's word or because nothing was asked in time.
- **The founder's tries on `dev`** (slice 11) open this page from the app.
