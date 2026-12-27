# Stage 4, api slice 3: the payment partner's adapter, and the simulated partner

`api/st4-partner`, after `api/st4-contract-payments`. No numbered migration, no route and no change to the contract. Its sources: spec §15, §16, §17, §40; T5, T13, T15, T24, T34, T35, T40, T41, T43, T44, T56, T57; ADR-009, ADR-076; `docs/plans/stage-4-api.md` section 3.

## 1. What it gives

Mon Bro's server will speak to one payment partner, not chosen yet (FQ21). This slice writes how it speaks to any of them, and a made-up one to speak to until then. Nothing uses either yet: payments do in `api/st4-payments`.

| Piece | File |
|---|---|
| What every partner's adapter answers | `services/api/src/money/partner.ts` |
| The simulated partner: its books, its answers, its messages, its statements | `services/api/src/money/simulated-partner.ts`, `db/dev/simulated_partner.sql` |
| The ways it can answer an instruction | `services/api/src/money/simulated-outcomes.ts` |
| Its adapter, which reads its texts and puts them in our words | `services/api/src/money/simulated-adapter.ts` |
| The tests every partner's adapter must pass | `tests/src/money/partner-suite.ts` |

## 2. The interface

Spec §15's operations: start and look up a collection, ask for and look up a refund, submit and look up a payout, a day's statement, and reading a message sent to our route.

- **An adapter tells and never decides.** It answers what the partner holds, in our words, with the partner's own text beside it as the evidence (T34, T56). Whether that confirms anything is for the one function that applies it, in the next slice, which compares each field with what it expected.
- **No answer isn't a refusal** (T35). `PartnerUnreachable` says nothing of what the partner did, whether the call was lost or its answer was. The caller asks again about the same instruction.
- **An answer that can't be read is `PartnerUnreadable`,** never « it never had it ». It says no more than no answer, and has the partner's text, so a person finds out why (T56). The text is never in the error's message, which a log may print (T57).
- **An answer may hold no movement, or two.** None: the partner holds nothing under our reference. Two for one collection: it debited the buyer twice, which the second one's own reference shows.
- **An instruction may be turned down with no movement made of it:** `declined` is the partner's code for it, and it's final. Without that word the worker would read « it never had it », send it once more, and wait two days to close it (`docs/plans/stage-4-never-had.md`).
- **A movement has two moments:** when the money moved, and when the partner took it back. The first stays once there's a second, so a confirmation we missed can still be placed before or after a campaign's close (F10).
- **Our reference is the operation's key** (T41). The same instruction again finds what the first made; another under the same reference is `PartnerReferenceReused`, never a second movement.
- **A code nobody mapped is `unknown`,** with the partner's own code kept for the person who looks (spec §15).
- **A message is read only if its signature holds** over its exact bytes and its time, five minutes either way. One that isn't signed leaves nothing. One that's signed is kept, whatever can be read of it: the whole movement; or only which instruction it's about, as some partners send, and then the partner is asked; or nothing, and then a person looks.
- **It names the most one payout may pay** on each network it pays to, or that its contract names none (`PayoutNetwork.mostXof`; `docs/plans/stage-4-payout-ceilings.md`).
- **No phone number goes through it** (T13): the buyer gives theirs on the partner's own page.
- **`simulated` is on the adapter,** so every record made from what it says carries it and every screen says « Simulation — aucun argent réel » (T44). `environment` is beside it: what one of a partner's environments says never confirms money of another.

**Two things wait for the partner's contract** (FQ21), and neither changes what's here:
- **The page where the buyer gives their number** has an address the partner answers with. The simulated partner has no page before Stage 6's checkout, which adds the address to the answer (`docs/plans/stage-4-api.md` section 3).
- **A message's time, on `dev`.** `dev`'s clock runs ahead of real time, and the simulated partner signs by `dev`'s clock. A real partner's test environment signs by real time, so its messages would all read as out of time there. Its adapter will need the exception ADR-039 made for Studio's codes, with an ADR of its own then. `prod`'s clock is real time.

## 3. The simulated partner

It stands for a company outside Mon Bro. **It keeps its own books,** which no other module reads: reconciling compares them with ours, as with a real one. It takes an instruction, writes once what it did and when that's done, and works out what it says from the server's clock (T1), so a gate can move `dev`'s clock and see it change.

**How it can answer an instruction,** chosen beforehand by our reference, by the payment a refund gives back, or by the shop a payout goes to. The first instruction it fits, of those it doesn't have yet, takes it, so another made after a refusal goes well. With nothing chosen, it succeeds.

| Outcome | What happens |
|---|---|
| `success`, `refused` | In progress, then done or refused after 20 seconds, with one message |
| `declined` | Turned down at once, however often it's asked, with no movement made |
| `silent_then_success`, `silent_then_refused` | No answer for 15 minutes, past FQ25's ten, then the truth |
| `late_success`, `two_days` | Still in progress an hour, or two days, later (F05, FQ126) |
| `never_received` | Our first call is lost; the same one again is taken |
| `message_twice` | One message, sent again half a minute later (F03) |
| `messages_out_of_order` | « In progress » arrives after the confirmation (F04) |
| `messages_disagree` | A refusal that isn't true, then the confirmation; a question brings the truth (F04) |
| `bare_message` | One message that says only which instruction changed |
| `no_message` | Only a question brings the answer |
| `wrong_amount` | It moves a smaller sum than asked, and says which (F13) |
| `debited_twice` | Two debits for one collection |
| `unmapped_code` | A code nobody mapped |

**What happens there without us,** by five functions the script `money` and the tests alone call: a payment taken back by the network, whole even when a part was given back (F10); a debit nobody asked for; a shop's debt paid back, in one or several parts (FQ128); money withdrawn; the partner's fee. And its statement can be made wrong: a line left out, or another amount (F13).

**It pays no more than 4 000 000 F CFA in one payout,** a ceiling as made up as the rest: above it, it turns the payout down, with no movement made and a code that isn't the account's (`docs/plans/stage-4-payout-ceilings.md`).

**It gives back no more than it took** (T40). A refund asked beyond what a payment has left is refused at once. The payment's row is locked while that's counted, and the clock is read after the wait (T1), so two refunds at once can't both fit, and none is given on a payment taken back meanwhile. A refund in progress holds its sum, even one it's going to refuse; once refused, it counts for nothing.

**It sends its messages itself,** signed, and again until our route has answered that they're stored: after 5 seconds, then twice as long each time, ten minutes at most. The sender is given the way to post them, so the next slice gives it our route over HTTP and the tests read them directly. No transaction is open while one is sent (T24).

**Its statement is a day of its account:** the balance at both ends and each movement between them, by the moment it was done. It answers nothing for a day that isn't over.

## 4. Never beside real money

- **Its tables are only on `dev` and in the tests.** They're not a migration: the script `money` makes them on `dev`, in `api/st4-money-script`. An API or a worker started outside `dev` beside any one of them stops at once (`simulatedPartnerPresent`), as it does beside the dev clock (T5).
- **They're closed like every table of the schema** (T15): owned by `monbro_app`, row-level security on, no policy, nothing granted. They hold no phone, name or account number, and a test lists every column.

## 5. Tests

`tests/src/money/`, on Postgres, with a fake clock: 80.

- **The suite every adapter passes,** ten cases against the interface alone: a debit said done only once it is; a refusal; one reference asked twice at once and again later, then with other terms; an instruction it never had; silence, then the truth; no more given back than taken; a message read, changed, unsigned, signed twice and from another day; a day's statement with balances that add up. It takes a partner that answers at once or later, that refuses with a movement or without, and that lists a day in any order.
- **Each outcome of section 3, for each kind of instruction it can be:** what's heard at first, just before it changes, once it has and days later, and each message a millisecond before it's due and when it is.
- **The races:** eight refunds at once of a payment that can hold three; a refund that waited for the payment to be taken back, and the other way round; one reference asked eight times at once; three senders at once.
- **The messages:** when each is sent again; the signature's time at its edges; every field given a wrong value or left out; an unreadable message kept once.
- **The answers that can't be read,** for each question and for a statement.
- **The statement over three days,** with every kind of line, its mistakes, and balances carried from one day to the next.
- **The books:** refused outside `dev`, by a worker's own process too; closed; made by `monbro_app` alone; written once.

`prod`'s API doesn't start at all before FQ11's answer, so its own call to the guard is read, not run.

**Not here:** anything of ours that listens. The route, the inbox, the evidence kept and the jobs that ask again are `api/st4-payments`; the script `money` is `api/st4-money-script`. The real partner's adapter waits for its contract (FQ21), and passes this suite in its test environment before any real money (T44).
