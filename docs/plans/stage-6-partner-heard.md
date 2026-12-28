# Stage 6: what the partner says is heard, and waits for nobody

`claude/partner-heard-17984522299291`, on 28 December 2026. No migration and no route; the contract gains two optional fields. Its sources: spec §15, §31, §33; T1, T34, T35, T41, T55, T56; F13, F15; S09.

## 1. A silent partner holds nobody else up

The worker keeps eight places for those who are paying (`payment.follow`, `partner.message`, `campaign.close`) and did everything else one job at a time. Four of the other kinds ask the partner too, and may wait twenty seconds for each answer: `refund.follow`, `payout.follow`, `payout_account.check` and `statements.fetch`. While it says nothing, a reservation past its time, a photo to check or a price to ask waited behind them.

They now have places of their own, four of them (`ASKERS_AT_ONCE`, `services/api/src/worker-loop.ts`), and the claim knows three queues instead of two (`services/api/src/jobs.ts`). The leases, the tries and the locks are the same, and no connection to the database is kept while the partner thinks (T24), so the worker's four are enough. The partner may be asked twelve things at once instead of nine: a limit of the contracted partner's would be set here.

Two things of the statements rested on one queue:

- **A day isn't compared while a look goes on** (`statements.ts` `isLooking`). A look may keep a later day before an earlier one; compared at once, that day would be closed without what the earlier one tells, for good.
- **A look ends a minute before its lease does,** and goes on at once with the days left. Past its lease, a second one would have begun beside it.

## 2. A message nobody understood is shown

The partner's signed message is kept as it came. When it names one of our payments, refunds or payouts, that one's record is asked for; when it tells of money that moved and that nobody asked for, it has its difference. One that does neither is marked for a person (`outcome = 'unread'`) and was in the database alone: one that can't be read, or about something that isn't ours with a code or a currency we don't know.

- `getStudioMoneyHealth` counts them, with the time of the last: `unread_messages` and `last_unread_message_at`, for thirty days. Nothing settles one in Studio, so its line goes by itself.
- Studio says it on Paiements, under « À savoir »: « 1 message du partenaire n’a pas été compris, le 6 décembre à 16:20. Demander au partenaire ce qu’il disait. » Its bytes stay where no route reads them (T13).
- One that says money hasn't moved, still under way or refused, isn't counted.
- The worker's line about each is a warning.
- Both fields are optional in the contract, so Studio reads an answer that comes without them, and the other way round, while one is deployed before the other.

## 3. A date that can't be

A movement says when it happened, and we reckon from it: the days whose statement we ask for, the 48 hours before a shop's share may be sent, a payment's place in the day's books. One dated in 1970 or next year was taken as it was said.

A date before 1 December 2026, when no money could move for Mon Bro, or more than an hour ahead of the server's clock, now makes the partner's words ones that can't be read (`isDated`, `services/api/src/money/partner.ts`), as an amount written in letters does:

- **in an answer,** it's kept with `readable = false`, what hasn't ended is to be checked, and the partner is asked again, until its record says a date that can be;
- **in a message,** it's kept without a movement, and the partner is asked about what it names. If it names nothing of ours, it's counted (section 2).

An hour is for a clock that's ahead of ours. A statement already holds only lines of its own day.

**What had ended is for a person after a day.** A payment or a refund that had ended, of which we hear something else, keeps how it ended while its record is asked for. When that record couldn't be read, whatever the reason, nobody was told: it could have been taken back. After 24 hours it's now to be checked too (`answers_disagree`, `mismatch`; `partner-talk.ts` `unreadForLong`), as a payout already was, and stands as it did once its record can be read and says the same.

## 4. Tests first

- `tests/src/money/silent-partner.test.ts`: five refunds to send, a partner that says nothing, and the worker's four connections: four wait for it, a buyer's payment is confirmed and another job is done meanwhile, never more than four wait, and the worker stops once they're answered.
- `tests/src/money/statements.test.ts`: a later day kept first isn't compared while the look asks for the earlier one, and both then agree to the franc; a look of slow answers ends in time and goes on at once.
- `tests/src/uploads/worker.test.ts`: each kind is claimed by its own queue, in the order of its hour.
- `tests/src/money/health.test.ts`: one that names our payment, one that has its difference and two of money that hasn't moved aren't counted; one that can't be read, one with an unknown code, one in euros and one with a sum in words are, with the last one's time, not while they wait for their turn, and no longer after thirty days; each logged as a warning.
- `tests/src/money/payments.test.ts`: a payment dated in 1970, on 30 November 2026, in two hours and in the year 58993, or taken back in two hours, is to be checked, and is the buyer's once the partner corrects its record; one dated an hour ahead is read. `provider-events.test.ts` has each limit to the millisecond.
- `tests/src/money/payment-record.test.ts` and `refunds.test.ts`: a payment and a refund that had ended, whose record can't be read, are as they were for a day, then to be checked, then as they were once it can.
- `apps/studio/src/money-health.test.ts` and `apps/studio/e2e/waiting.spec.ts`: the words, for one and for several; an answer without the fields; a count without its time refused.

## 5. Not in it

- **A statement that can't be read:** its reason and its text kept, and said in Relevés. It needs a column, so it comes with the next change to the money's tables, and with it an index on the messages nobody understood: until then their count reads every message kept, which the pilot's few allow.
- **A statement the partner corrects later** is read once, as before (FQ21).
- **A sale handed over** while a payment's record is asked for goes on, as it did.

## 6. The review

A fresh reader of the first version, corrected: a payment already confirmed and taken back on a day that can't be was shown to nobody; a message with a code or a currency we don't know wasn't counted; two days of the partner's account could be compared out of their order; a look could outlast its lease beside another; the worker's four connections weren't what the test gave it.
