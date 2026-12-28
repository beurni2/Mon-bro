# Stage 4, api slice 4a: the journal's rules

`api/st4-posting-rules`, from `main`, beside the contract's parts 2 and 3. `packages/domain` alone: no route, no table, no change to the contract. Its sources: spec §13, §16, §17; T34, T35, T38 to T41, T43; ADR-076; FQ125, FQ127, FQ128; `docs/plans/stage-4-api.md` section 4.

## 1. What it gives

One pure function, `posting` (`packages/domain/src/money/posting.ts`), says which accounts an event moves and by how much. Slice 4b writes its answer in the database; every later slice calls it and none works an entry out itself. Beside it, a refund's state `cancelled`.

- **What a debit holds and what happened, in; balanced lines, out.** `balances` sums a debit's lines, and `posting` reads that sum. So an amount the journal already knows is never passed again, and can't be passed wrong: a failed order gives back what's pending, whatever the caller believes it to be. The caller gives only what the partner's evidence or the order's terms say.
- **One debit at a time.** Each line names one debit of the partner's, so another buyer's money can't be taken for this one (FQ128). A second debit for one order has books of its own.
- **It refuses what the debit can't have** (`RangeError`): a refund confirmed for more than is owed, a payout of a share that isn't ready, a second first entry. The caller checks first and opens a difference with the partner; it never forces an entry.

## 2. The events

| Event | Row of the plan's table | Amounts given |
|---|---|---|
| `payment_confirmed` | A payment as expected | Principal, the buyer's fees |
| `payment_unexplained` | A sum we can't match | What was really taken |
| `unexplained_matched` | It's its order's | What the order asked for of it, the buyer's fees; the rest goes back (spec §13) |
| `unexplained_owed_back` | It goes back whole | None |
| `order_succeeded` | The final price | The final price |
| `pending_owed_back` | The order fails, or the debit serves none | None |
| `share_owed_back` | Can't supply, or a dispute, before the payout | None |
| `share_payable` | Handed over, the time passed, nothing blocking | None |
| `refund_confirmed` | The partner confirms a refund | What it gave back |
| `payout_confirmed` | The partner confirms a payout | What it sent and its fees: together the share, whole, or refused |
| `paid_share_owed_back` | A dispute once the payout is confirmed | What the shop kept: its share as paid out, fees included, less what it gave back |
| `debt_returned` | The shop's money comes back | What came back |
| `payment_taken_back` | The partner takes a payment back | What it took back |
| `taken_back_covered` | It comes out of what the order still holds | The refunds on their way; whether the goods were handed over |
| `taken_back_borne_by_shop`, `taken_back_lost` | An approved correction says who bears the rest | What the shop kept |
| `partner_fee`, `money_out_unexplained` | The statement's own lines | The line's sum |
| `money_out_lost` | An approved correction: money out that nobody owed (`docs/plans/stage-4-corrections.md`) | What left |
| `own_money_in` | An approved correction: what Mon Bro put at the partner itself (`docs/plans/stage-4-own-money.md`) | What came in |

The plan's last row, a correction « as proposed », comes with slice 9, which decides what a correction of a difference may be.

## 3. What the rules settle

- **Nothing is owed to a buyer twice** (T39). When money becomes the buyer's again, what they already took back from the partner comes off first, whether it still waits or was written off as lost, and only the rest is owed: a buyer who took 3 000 back of the 15 000 paid, after 5 000 returned, and then wins the dispute, is owed 7 000 of the shop's 10 000.
- **What's taken back comes out in one order:** money nobody matched, what's pending, the refund not sent, then the shop's share unless the goods were handed over. A refund already on its way is left alone, and what the buyer then has twice waits for a person.
- **A shop never bears more than it kept,** and gives nothing back twice. The rest stays open for another correction.
- **A correction comes last.** It's refused while the debit still holds anything of its buyer's, a refund on its way included: that covers what was taken back first.
- **A buyer's fee taken back with the payment** waits like the rest: who bears it is for the partner's contract (FQ21). All fees are zero until then.
- **`cancelled` frees a refund's amount.** A refund not sent yet, once the partner took the payment back, will never be sent. T41's list of states says so now. A part is made as a new refund, for what remains.

**What it can't see, and its callers must:**
- **A payout or a refund on its way.** They wait for the partner's word before anything else (ADR-077; slices 6 to 8b).
- **A payment taken back in a way that isn't clear** (spec §17). It waits whole: nothing of that payment is owed back or covered until the partner says what happened (slice 7).
- **The same event twice.** The database's key on the source event refuses it (slice 4b).

**Two sums no event here clears:** a shop's debt never paid back, and money out that nothing explains. Both stay open and shown, for slice 9's corrections.

## 4. Tests

`packages/domain/src/money/posting.test.ts`:
- **The spec's worked example,** franc for franc, the deposit of 3 000, and « can't supply » on each.
- **Each way a payment can go wrong,** by hand: a wrong sum, a second debit, a dispute before and after the payout, a payment taken back at each moment.
- **The refusals.**
- **Generated histories:** three payments at once, each on one of ten courses or none, with anything at all in between. After each entry: it balances; the partner's account is what the partner's own events say; no account is below zero but the unexplained one; whenever something is owed to the buyer, it, what they were given and all they took back come to no more than they paid; the shop never had more than the final price nor owes more than it kept. Once everything is settled, only fees, losses and unexplained money out are left. A last test checks that the histories reach every event, and refusals.

A fresh payments auditor read the rules before anything used them, and found one serious fault: a payment taken back and written off as lost, then a dispute won, owed the buyer the same money again. The rules and the generated histories were both corrected, since the histories hadn't seen it. Then 22 faults were planted one at a time, in the session, that one among them: each was caught.
