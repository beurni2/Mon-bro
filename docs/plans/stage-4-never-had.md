# Stage 4: a refund or a payout the partner never had

`claude/partner-instructions-179833942718842`, on 27 December 2026. One migration, `0082_never_had.sql`: a column more on a refund and on a payout. No route; three fields more in what Studio reads. Its sources: spec §15 to §17, §27; T9, T24, T34, T41, T42; F13, F14, F16; FQ21, FQ126, FQ128, FQ148; `docs/plans/stage-4-refunds.md` section 4 and `docs/plans/stage-4-settlements.md` sections 4 and 5, whose lines on this it replaces.

## 1. The rule

Mon Bro sends a refund or a payout to the partner once, under a reference drawn before the call, then asks what became of it. The partner may answer that it has nothing under that reference: the call was lost on the way.

| | What happens |
|---|---|
| **An hour after it left, still never had** | The very same instruction leaves once more by itself, under the same reference |
| **A payout, if something holds one of its sales, its shop or its account by then** (a case opened, a sale that waits its 48 hours again, a restriction, a suspension) | It doesn't leave. The partner is still asked, and it leaves if what held it has ended |
| **A payout whose shop is paid on another account since** | It never leaves again, and is closed as below: its sales join another payout |
| **A refund, if its payment is in doubt,** or if more may have left that payment than we count | The same as a payout something holds |
| **A refund whose shop's money didn't stay** (FQ128) | It waits for it again, as before it first left, for as long as that takes, and isn't closed meanwhile |
| **While a statement of the partner's may have it** (a difference nobody has explained yet) | It doesn't leave |
| **It left twice** | It never leaves a third time by itself. The partner is still asked |
| **Its record has had nothing of it for two days without a break, and its statements don't have it either** | It's closed, as one that failed |

**The two days** begin with the record's first answer that has nothing of it: no movement, or only ones that had failed. They begin again, with the next such answer:

- when it leaves once more;
- when a message speaks of it, or only says that something changed;
- when the record names a movement that moved the money, or that may, or gives an answer that nobody can read, however late it comes;
- when the record is heard again after more than fifteen hours without a word of it. It's asked every six hours by then: one question lost breaks nothing, two in a row do.

Until then its money could still leave, and nobody saw what the partner did meanwhile. A person's questions change nothing of them.

**The statements** it takes are those of each day from the one it first left, read an hour early for the two clocks, to the one after those two days began, here and compared, with no open difference about it, nor about a movement of its kind that nothing here is about: that may be this very one, without our reference. A movement of a day before it first left can't be, nor one that the partner said was for another shop. Nor is one closed, or sent again by itself, while what the account changed by with no line, on a day after the one it first left on, isn't settled: its money may be in that, whatever the sum (`stage-4-off-statement.md`, section 3). While a statement is missing or such a difference is open, it's asked about on.

**Closed, a payout** frees its sales: the next one takes those nothing holds, and a decision that waited to know where the money was is applied (FQ128). **Closed, a refund** is finance's to make again, by « Relancer le remboursement », as any the partner refused.

**One the partner told us of, and has no trace of since,** isn't one it never had. It told us of it by naming a movement, under way, done or refused, or by a message that names none and only says that something changed. It never leaves again. It's « À vérifier », asked about on, and closed by the same test; when a message had said that it was refused, with that refusal's code. The same goes for one already closed: until then its sale is held, or no other refund is made in its place.

**One that is under way again,** when nothing was asked of it any more (it had said it was done for another sum, then that it wasn't), is asked about from there until it ends, like any other, whether a message says so or a person's question finds it.

Why each:

- **Once more, not for as long as it takes.** Under one reference a partner moves the money once, and the simulated one does. A partner whose record never showed what it did would move it again each time it's asked. Twice is the most that a lost call needs.
- **An hour.** A record far behind has shown it by then, and a short outage of the partner's is over: what lost the first call doesn't lose the second.
- **On a word just heard.** What held a payout may end hours after the partner's answer. An answer older than ten minutes, or followed by a question that had none, is asked for again before anything leaves.
- **Asked again before it leaves.** When a person sends a payout, everything that could hold its sales has just been asked (T42). Hours later that may no longer be true, and since the partner has nothing, nothing has left: what holds a sale now counts again.
- **Two days, and the statements.** Its record says what became of our call; its statements say, day by day, all that it moved (spec §16). Neither having it is the most that a partner can say of a call it never had. What it had under way until yesterday may be in tomorrow's statement, so the days count from there.
- **Not through a silence.** A partner back from an outage may still carry out what it had, and its record be behind. One word before the silence and one after it aren't two days without a trace.
- **Written down, not worked out.** The history doesn't keep an answer that says the same again, so it can't say when the days began. The row does. The database ends them by itself when the instruction leaves again or when the partner's last word is another one, also as a server that doesn't know of them writes it, before this one in a deploy or after a rollback (T59).
- **Closed, not left waiting.** Its sales would be held for good, with the decisions that wait for it, and nobody could press anything. A refund that waits for its shop's money holds nothing back, and nobody could make another before that money is there. Once the partner has taken its payment back, it waits for nothing: it's closed like any other, then cancelled, since nothing is owed any more.

**If it was made after all,** once closed: a message, the partner's record or a statement says so, and it's treated as one paid after a refusal. Its sales are held by `partner_difference` at once, and nothing pays them a second time (`docs/plans/stage-4-settlements.md` section 5).

**What waits meanwhile** (FQ148): when one of a payout's sales is held, its other sales wait with it until it's closed, two to three days. Nothing says sooner that the first call never left.

## 2. How

- `services/api/src/money/partner-talk.ts`: `GOES_AGAIN_MS` (an hour), `MOST_SENT` (2), `STILL_SAID_MS` (ten minutes), `NEVER_HAD_MS` (48 hours), `UNHEARD_MS` (fifteen hours).
- `instruction-word.ts`, `standing`: what the partner's record says of an open one. `goesAgain` asks that it left less than twice, that no statement may have it, then the kind's own `mayGoAgain`: it `goes`, it's `held`, or it `waits` for its shop's money. One that's held is closed once `neverHad` says so. `nothingSince` says when the two days began, kept in the row's `nothing_since` (0082): each sending, each message and each other answer empties it: the database at a sending and at another last word, the code for the rest. `turnComes` has the worker's turn come after an answer: to send one again, or to ask about one that had nothing more to say before it and has again. `toldOtherwise` tells one it told us of from one it said had moved: the first is asked about on (`askedOn`), and how a closed one stands follows the same test. `refusedWith` finds the code of the message that said it was refused.
- `differences.ts`: `mayBeOf`, which differences may be about one; `leftTwice` and `mayLeaveAgain`; `neverHad`, the two days, then the statements they take; `notHad`, what Studio's reads ask, of one the partner still says it never had since it last left (`stillNotHad`), or that it had told us of and has no trace of (`lostTrace`).
- `shares.ts`, `whatKeeps`: what holds a payout's sales, its shop or its account, each reason once with the record it's followed in, asked as if it had never left (`salesMoney`'s `neverLeft`). `nothingKeeps` lets it leave, once each of its sales may be paid today, and Studio's read gives the same reasons.
- `refund-word.ts`, `mayLeave`: what holds a refund, the first time and the second alike.
- `refund-reads.ts`, `refundAwaits`: one that waits for its shop's money again reads as due, and as waiting for it, not as sent, as soon as the partner says that it never had it; not one that a statement may have, nor one that left twice. `repayments.ts`, `goOn`: once that money is back, the partner is asked about it at once. `corrections.ts`: what two people settle about that very money doesn't wait for the refund, which waits for it.
- `payout-jobs.ts` and `refund-jobs.ts`, `leaves`: all of it is asked again under the locks as it leaves (`leavesAgain`), since something may have come between the answer and the sending.
- **Locks:** a payout's question to the partner takes the switches, shared, and its shop's verification before its sales, as its sending by an operator does (ADR-077): a restriction or a suspension comes wholly before the second sending, or wholly after.
- **The contract:** `next_sending` on `StudioRefund` and `StudioPayout`, while the partner's last word is that it has nothing of it: `again`, `kept` or `none`. `kept_by` on `StudioPayout`: what keeps it, as `StudioHold`s, the same as a sale's that waits; with `none`, the difference that keeps it from being closed. `no_trace` on both and on their summaries: it's over because the partner has no trace of it, not because it refused it, and it hasn't said since that it failed; or it had told us of it, and is still asked. A refund closed, so or as refused, of which the partner says something else reads as an answer that doesn't match from that word on, until its record settles it, even while nobody can ask it: its buyer may have the money. Of a payout, its page says so by its history. All three are in the whitelists of finance's reads and of nobody else (T9).
- **Studio** (S10, S11) says what comes next, once, on the page itself, also before a day has passed, when nothing is wrong yet: that the same one leaves a last time; that it's kept for now, with each reason and the way to where it's settled; or that it doesn't leave any more, and why; then how it ends. The answer to « Vérifier le statut » says only what the partner answered. One closed so reads « Aucune trace chez le partenaire », in the lists and on its page, never « Refusé par le partenaire »; so does one that the partner had told us of, whose page says that its money may have moved. Where a sentence spoke of either end, it no longer names a refusal: « Le partenaire avait d’abord dit que ce versement n’était pas parti. », « Versement peut-être payé malgré tout », « Ses achats non bloqués peuvent partir dans un autre versement ». The two empty lists that named the refused name those without a trace too.

## 3. Tests first

On Postgres, with the clock moved by the test:

- `tests/src/money/never-had.test.ts`: a refund and a payout go again once, an hour after they left, and are closed two days later, with the books empty at the end; not a moment before; where the partner moves the money each time and its record is behind, it goes twice and no more; one nobody could ask about for three days goes again first; what the partner said a while ago is asked again before anything leaves; each thing that may hold a payout or a refund keeps it here, and it goes once that has ended; what never lets it leave again; with several sales, the next payout has all but the one held; what `next_sending`, `kept_by` and `no_trace` say, and what the partner's next word makes of one closed so.
- `never-had-days.test.ts`: when the two days begin: after a movement under way for days, its instruction turned down with no movement named, or another movement in its place that failed; after one under way for another sum, asked about on; not through a silence, after its second sending, a message or a first word that it has nothing; one question lost, and two in a row; an answer that nobody can read and that comes late; a person's questions; and a decision that waits for that payout gives nothing back meanwhile.
- `never-had-statements.test.ts`: not closed while the statement of a day is missing, nor while a movement without our reference may be it, until two people explain it; closed when that movement is another shop's, or of a day before; the statement that has it, with the same sum, another, or in two parts; one the partner told us of, by a movement or by a message that names none, open or closed already, and what Studio is told of it; one under way again when nothing was asked of it any more, asked about until it ends; one closed, of which the partner then says something else, and what two people settle of it; the two days begun again, by a record that had it under way, that nobody could read or that names another; a payout that left days after its operator sent it.
- `tests/src/db/refunds.test.ts` and `payouts.test.ts`: the database ends the two days at a sending and at another word, whichever server writes them.
- `payout-races.test.ts`: whatever may hold a sale, against a payout about to go again, in both orders.
- `shop-debts.test.ts` and `corrections-after.test.ts`: a refund the partner never had, whose shop's money didn't stay: it waits for it again, past its two days, and leaves once more when two people settled that it's back; not one that left twice, nor one that a statement may have, nor one whose payment the partner took back.
- `refund-random.test.ts`, `payout-random.test.ts`: every play with a statement each day, and never more than two sendings of one instruction.
- `gate-b.test.ts`, `payout-doubts.test.ts`, `refunds.test.ts`, `tests/src/support/waiting-decisions.test.ts`: the older expectations, where one went again after two minutes, a third time, or waited for good.
- Studio: `src/payments.test.ts`, `src/refunds.test.ts`, `src/payouts.test.ts`, and « jamais reçu » in `e2e/refunds.spec.ts` and `e2e/payouts.spec.ts`: sent once more, kept, sent no more, told of and lost, and closed, at 390 and 1280 points with axe.

## 4. What a real partner has to promise

The simulated one keeps the first three. A contract has to say all four in writing (FQ21):

- one reference of ours is one movement, however late the same request comes again;
- within the hour, its record says what it holds under a reference;
- what it carried out is in that day's statement or the next one's, under our reference or named by one of its messages;
- a movement still under way names our reference, in its record or in its message. One that names none is a difference once it's done, and keeps nothing from being closed before.

## 5. Not in it

- **One the partner said was done, for another sum, then wasn't, and has no trace of:** no difference is left of it, and it stays « À vérifier » until the partner says more, by itself or to a person's question, as before.
- **The partner's own ceiling for one payout,** and saying when the same money was refused twice: `docs/plans/stage-4-payout-ceilings.md`.
- **Payments:** a buyer's debit is never sent again by the server. The buyer approves it on their phone (`docs/plans/stage-4-payments.md`).
