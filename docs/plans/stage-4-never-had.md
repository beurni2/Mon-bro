# Stage 4: a refund or a payout the partner never had

`claude/partner-instructions-179833942718842`, on 27 December 2026. No migration and no route; one field more in what Studio reads. Its sources: spec §15 to §17, §27; T9, T24, T34, T41, T42; F13, F14, F16; FQ21, FQ126, FQ128; `docs/plans/stage-4-refunds.md` section 4 and `docs/plans/stage-4-settlements.md` sections 4 and 5, whose lines on this it replaces.

## 1. The rule

Mon Bro sends a refund or a payout to the partner once, under a reference drawn before the call, then asks what became of it. The partner may answer that it has nothing under that reference: the call was lost on the way. Two minutes after it left, by when its record has caught up:

| | What happens |
|---|---|
| **The first time** | The very same instruction leaves once more by itself, under the same reference |
| **A payout, if something holds one of its sales or its shop since** (a problem reported, a restriction, a suspension, another account) | It doesn't leave. The partner is still asked, and it goes if what held it has ended |
| **A refund, if its payment is in doubt** | It waits, as before it first left, and goes once that's settled |
| **It left twice** | It never leaves a third time by itself. The partner is still asked |
| **Two days after it last left, still never had** | It's closed as one that failed |

**Closed, a payout** frees its sales: the next one takes those nothing holds, and a decision that waited to know where the money was is applied (FQ128). **Closed, a refund** is finance's to make again, by « Relancer le remboursement », as any the partner refused.

Why each:

- **Once more, not for as long as it takes.** Under one reference a partner moves the money once, and the simulated one does. A partner whose record never showed what it did would move it again each time it's asked. Twice is the most that a lost call needs.
- **Asked again before it leaves.** When a person sends a payout, everything that could hold its sales has just been asked (T42). Hours later that may no longer be true, and since the partner has nothing, nothing has left: what holds a sale now counts again.
- **Two days.** The partner is asked every six hours by then, so it closes between 48 and 55 hours after it last left. That's past the next morning's statement (05:50), which has the movement if there was one: then it's paid, or a difference (F13), and never closed so.
- **Closed, not left waiting.** Its sales would be held for good, with the decisions that wait for it, and nobody could press anything.

**If it was made after all,** once closed: a message, the partner's record or a statement says so, and it's treated as one paid after a refusal. Its sales are held by `partner_difference` at once, and nothing pays them a second time (`docs/plans/stage-4-settlements.md` section 5).

## 2. How

- `services/api/src/money/instruction-word.ts`, `standing`: what the partner's record says of an open one. `goesAgain` counts the times it left, and asks the kind's own `mayGoAgain`; past `NEVER_HAD_MS` (`partner-talk.ts`), one that doesn't go is `refused`.
- `payout-word.ts`, `mayGoAgain`: nothing holds any of its sales, its shop or its account. `shares.ts` answers it as it does before a sending, for sales already in this payout.
- `payout-jobs.ts`, `leaves`: it's asked again under the locks as it leaves, since something may have come between the answer and the sending.
- **The contract:** `goes_again` on `StudioRefund` and `StudioPayout`, the whole records: the same one leaves once more by itself. In the whitelist of finance's two reads and of nobody else (T9).
- **Studio** (S10, S11) says what comes next, once: that the same one leaves a last time, or that it doesn't and what will be possible after two days. One closed so reads « Jamais reçu par le partenaire », in the lists, on its page and in its history, never « Refusé par le partenaire ». Where a sentence spoke of either end, it no longer names a refusal: « Le partenaire avait d'abord dit que ce versement n'était pas parti. », « Versement peut-être payé malgré tout ».

## 3. Tests first

- `tests/src/money/never-had.test.ts`, on Postgres: a refund and a payout go again once and are closed after two days, with the books empty at the end; where the partner moves the money each time and its record is ten minutes behind, it goes twice and no more; each thing that may hold a payout keeps it here, and its sale is held once it's closed; it goes once that has ended; a report made between the answer and the sending keeps it here; with several sales, the next payout has all but the one held; made after all, by a message or by the statement, no other pays its sale; a decision that waited is applied; the statement of the day it left counts, with the same sum or another; and what `goes_again` says.
- `services/api/src/money/`'s unit tests, `tests/src/money/payout-doubts.test.ts`, `refund-random.test.ts` and `tests/src/support/waiting-decisions.test.ts`: the older expectations, where a third sending or an endless wait stood.
- Studio: `src/refunds.test.ts`, `src/payouts.test.ts`, and « jamais reçu » in `e2e/refunds.spec.ts` and `e2e/payouts.spec.ts`: sent once more, sent no more, and closed, at 390 and 1280 points with axe.

## 4. Not in it

- **What the partner owes us for this to be safe** is FQ21's to get in writing: one reference is one movement, however late the same request comes, and its record is never more than two minutes behind.
- **The partner's own ceiling for one payout,** and telling someone when two payouts in a row are refused: the next slice.
- **Payments:** a buyer's debit is never sent again by the server. The buyer approves it on their phone (`docs/plans/stage-4-payments.md`).
