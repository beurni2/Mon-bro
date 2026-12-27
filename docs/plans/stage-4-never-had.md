# Stage 4: a refund or a payout the partner never had

`claude/partner-instructions-179833942718842`, on 27 December 2026. No migration and no route; two fields more in what Studio reads. Its sources: spec §15 to §17, §27; T9, T24, T34, T41, T42; F13, F14, F16; FQ21, FQ126, FQ128, FQ148; `docs/plans/stage-4-refunds.md` section 4 and `docs/plans/stage-4-settlements.md` sections 4 and 5, whose lines on this it replaces.

## 1. The rule

Mon Bro sends a refund or a payout to the partner once, under a reference drawn before the call, then asks what became of it. The partner may answer that it has nothing under that reference: the call was lost on the way.

| | What happens |
|---|---|
| **An hour after it left, still never had** | The very same instruction leaves once more by itself, under the same reference |
| **A payout, if something holds one of its sales or its shop by then** (a problem reported, a restriction, a suspension, another account) | It doesn't leave. The partner is still asked, and it goes if what held it has ended |
| **A refund, if its payment is in doubt** | It waits, as before it first left, and goes once that's settled |
| **While a statement of the partner's may have it** (a difference nobody has explained yet) | It doesn't leave |
| **It left twice** | It never leaves a third time by itself. The partner is still asked |
| **Two days after it last left, still never had, and the partner's statements don't have it either** | It's closed, as one that failed |

**The statements** it takes to close one are those of each day from the one it first left to the one after it last left, here and compared, with no open difference about it, nor about a movement of its kind that nothing here is about: that may be this very one, without our reference. A movement the partner said was for another shop doesn't count. While a statement is missing or such a difference is open, it's asked about on.

**Closed, a payout** frees its sales: the next one takes those nothing holds, and a decision that waited to know where the money was is applied (FQ128). **Closed, a refund** is finance's to make again, by « Relancer le remboursement », as any the partner refused.

**One the partner named a movement of, and has no trace of since,** isn't one it never had: its message says that it had it. Whether that message said it was under way or refused, it never goes again. It's « À vérifier », asked about on, and closed by the same test, two days after that word. The same goes for one already closed: until then its sale is held, or no other refund is made in its place.

Why each:

- **Once more, not for as long as it takes.** Under one reference a partner moves the money once, and the simulated one does. A partner whose record never showed what it did would move it again each time it's asked. Twice is the most that a lost call needs.
- **An hour.** A record far behind has shown it by then, and a short outage of the partner's is over: what lost the first call doesn't lose the second.
- **On a word just heard.** What held a payout may end hours after the partner's answer. An answer older than ten minutes is asked for again before anything leaves.
- **Asked again before it leaves.** When a person sends a payout, everything that could hold its sales has just been asked (T42). Hours later that may no longer be true, and since the partner has nothing, nothing has left: what holds a sale now counts again.
- **Two days, and the statements.** Its record says what became of our call; its statements say, day by day, all that it moved (spec §16). Neither having it is the most that a partner can say of a call it never had.
- **Closed, not left waiting.** Its sales would be held for good, with the decisions that wait for it, and nobody could press anything.

**If it was made after all,** once closed: a message, the partner's record or a statement says so, and it's treated as one paid after a refusal. Its sales are held by `partner_difference` at once, and nothing pays them a second time (`docs/plans/stage-4-settlements.md` section 5).

**What waits meanwhile** (FQ148): when one of a payout's sales is held, its other sales wait with it until it's closed, two to three days. Nothing says sooner that the first call never left.

## 2. How

- `services/api/src/money/partner-talk.ts`: `GOES_AGAIN_MS` (an hour), `MOST_SENT` (2), `STILL_SAID_MS` (ten minutes), `NEVER_HAD_MS` (48 hours).
- `instruction-word.ts`, `standing`: what the partner's record says of an open one. `goesAgain` asks that it left less than twice, that no statement may have it, and the kind's own `mayGoAgain`; `neverHad` closes it. `toldOtherwise` tells one it named a movement of from one it said had moved: the first is asked about on (`askedOn`), and how a closed one stands follows the same test.
- `differences.ts`, `mayLeaveAgain` and `neverStated`: the statements' part, on `app.partner_statement` and the open differences.
- `shares.ts`, `nothingHolds`: whether nothing holds a payout's sales, its shop or its account, asked as if it had never left (`salesMoney`'s `neverLeft`). Studio's read asks the same, so `goes_again` is false while something holds it.
- `payout-jobs.ts` and `refund-jobs.ts`, `leaves`: all of it is asked again under the locks as it leaves (`leavesAgain`), since something may have come between the answer and the sending.
- **Locks:** a payout's question to the partner takes the switches, shared, and its shop's verification before its sales, as its sending by an operator does (ADR-077): a restriction or a suspension comes wholly before the second sending, or wholly after.
- **The contract:** `goes_again` on `StudioRefund` and `StudioPayout`, the whole records: the same one leaves once more by itself. `never_had` on both and on their summaries: it's over because the partner never had it, not because it refused it, whatever the partner says since. In the whitelist of finance's reads and of nobody else (T9).
- **Studio** (S10, S11) says what comes next, once: that the same one leaves a last time; that it's kept for now, and why; or that it doesn't leave any more, and what will be possible once it's closed. One closed so reads « Jamais reçu par le partenaire », in the lists, on its page and in its history, never « Refusé par le partenaire ». Where a sentence spoke of either end, it no longer names a refusal: « Le partenaire avait d’abord dit que ce versement n’était pas parti. », « Versement peut-être payé malgré tout ». The two empty lists that named the refused name those never received too.

## 3. Tests first

On Postgres, with the clock moved by the test:

- `tests/src/money/never-had.test.ts`: a refund and a payout go again once, an hour after they left, and are closed two days later, with the books empty at the end; not a moment before; where the partner moves the money each time and its record is behind, it goes twice and no more; one nobody could ask about for three days goes again first; what the partner said a while ago is asked again before anything leaves; each thing that may hold a payout keeps it here, and it goes once that has ended; with several sales, the next payout has all but the one held; what `goes_again` and `never_had` say, whatever the partner says since.
- `never-had-statements.test.ts`: not closed while the statement of a day is missing, nor while a movement without our reference may be it, until two people explain it; closed when that movement is another shop's; the statement that has it, with the same sum, another, or in two parts; one the partner's message named, open or closed already.
- `payout-races.test.ts`: whatever may hold a sale, against a payout about to go again, in both orders.
- `refund-random.test.ts`, `payout-random.test.ts`: every play with a statement each day, and never more than two sendings of one instruction.
- `gate-b.test.ts`, `payout-doubts.test.ts`, `refunds.test.ts`, `tests/src/support/waiting-decisions.test.ts`: the older expectations, where one went again after two minutes, a third time, or waited for good.
- Studio: `src/payments.test.ts`, `src/refunds.test.ts`, `src/payouts.test.ts`, and « jamais reçu » in `e2e/refunds.spec.ts` and `e2e/payouts.spec.ts`: sent once more, kept, sent no more, and closed, at 390 and 1280 points with axe.

## 4. What a real partner has to promise

The simulated one keeps all three. A contract has to say them in writing (FQ21):

- one reference of ours is one movement, however late the same request comes again;
- within the hour, its record says what it holds under a reference;
- what it carried out is in that day's statement or the next one's, under our reference or named by one of its messages.

## 5. Not in it

- **The partner's own ceiling for one payout,** and telling someone when two payouts in a row are refused: the next slice.
- **Payments:** a buyer's debit is never sent again by the server. The buyer approves it on their phone (`docs/plans/stage-4-payments.md`).
