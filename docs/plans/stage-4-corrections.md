# Stage 4, slice 9b: what a person may do about a difference

The api lane's plan for slice 9b (`docs/plans/stage-4-reconciliation.md` section 1; the contract is `docs/plans/stage-4-contract.md` section 3). Spec §15, §16, §17, §19; ux S12; F13; T7, T9, T14, T24, T34, T35, T38 to T43, T54; FQ125, FQ127; ADR-077.

## 1. Two steps, two pull requests

| # | Branch | What | Migration |
|---|---|---|---|
| 1 | `api/st4-give-back` | « Rendre cet argent »: money nobody asked for, or of another sum than asked, goes back to whoever paid it. One person starts it: no sum is typed, and the money can only go where it came from | 0071 |
| 2 | `api/st4-corrections` | A correction one person proposes and another approves (FQ127): what our books take of the partner's side, and who bears what's missing; the same for a payment taken back | 0072 |

The partner's late word (`api/st4-late-evidence`) then takes 0073, and the measures 0074.

## 2. Giving back money nobody asked for

- **What may go back** is worked out in one place, for the read and for the command: `givesBackXof` (`services/api/src/money/give-back.ts`), the contract's `give_back_xof`. All of these at once:
  - the difference is open and about a payment, and we recorded nothing of it: a debit nobody asked for, or one of another sum than asked;
  - the partner says what our debit says: once, and that sum, and no line of its statements has another sum for it;
  - its payment is still to be examined for that reason, and neither its record nor that of the payment it repeats is being asked. One whose record says otherwise, or that was taken back, may not be there to give;
  - for a debit nobody asked for, whose record can't be asked: the partner's last word still says that it took that sum (`deniedUnasked`, `services/api/src/money/payments.ts`), whichever payment of ours it names it for: such a word is kept in that debit's own history too (`hearOfNobody`, `money/payment-word.ts`). If it denies it after the step, the refund doesn't leave, and one the partner refused can't be made again;
  - no statement has it, or a part of it, going back, and no other difference says that the partner may hold less of its payment than we count: its refund would wait for that one.
- **A line of a statement is about the debit it is**, before the payment whose reference it gives back (`paymentAbout`, `money/about.ts`): that's where the two sides are compared.
- **It's all of the debit.** The command sends a reason and nothing else (T39, T43).
- **In one transaction** (T54): what the difference is about is locked as its own words lock it (order, debit, payment and its repeats; ADR-077), then the difference, then the clock is read. The journal then owes the money back (`unexplained_owed_back`), which makes its refund; the payment is `confirmed`, with no place (T35); the difference gets its two steps, `given_back` and `settled`; the trail says who and why.
- **The refund leaves like any other** (T39 to T41): the same instruction, sent once, asked about until the partner confirms it. For a debit nobody asked for, it names the partner's own reference of that debit and no shop.
- **An order whose payment took another sum** waits again: its buyer may pay the sum asked. Until then « Payer » finds the first payment.
- **A payment of ours that the partner later named that same debit for** can't have it: it's nobody's, and has gone back. Once its record says so again, it ends with nothing taken (`endedElsewhere`, `services/api/src/money/payment-word.ts`), and its buyer may pay again. Giving the money back has that record asked at once.
- **The database says so too** (0071): a difference given back is about money that came in once, in one payment we never recorded as an order's, and at the commit the journal owes all of that money back because of that difference.
- **A known limit:** the buyer of such a payment isn't shown the refund of the debit, since nobody can say that it was theirs. Studio's page of the difference has it.

**Also here, what 0070 missed:** what a shop gave back of its debt, which a message told and its day's statement leaves out, opened no difference, since the message counted as the partner's word beside the statement (`gapsOfDebt`, `services/api/src/money/differences.ts`). Now only a statement stands for a statement there, as it does for a payment, a refund and a payout. A word of another sum, or of one nobody could count, still shows at once.

What waits for `api/st4-late-evidence`:
- a statement whose line has more than the payment we recorded (the rest would have to be recorded first, then given back);
- a refund that stays due because the partner denied its debit after the step: our books still owe it, and only the partner's evidence can end it;
- a debit nobody asked for that a message denied and a later statement has all the same: until the partner says it again in a message, it isn't offered.

## 3. Corrections

Written with their pull request: which correction each difference allows, what each one posts, what makes a proposal out of date, and who may approve it. `docs/plans/stage-4-contract.md` section 3 has the table.

## 4. Tests of the give-back

- `tests/src/money/give-back.test.ts`: both kinds of such money, whole, once, with their refunds; the order paid again; the same key, another, and an old version; what isn't offered: a payment of ours, another sum in the statement, money taken back or denied since, whichever payment of ours it's named for, a record that disagrees or hasn't answered, for it or for the payment it repeats, a refund's difference; the payment that named the debit; the partner's word after; a refused refund whose money the partner then denies.
- `tests/src/money/statement-random.test.ts`: finance gives back what it may, at any moment of the made-up months.
- **Races:** two people; a person and the partner's taking back, each first.
- `tests/src/db/give-back.test.ts`: what 0071 refuses.
- `tests/src/money/statements.test.ts`: what a shop gave back, left out by its statement though a message told of it, then in a later one; and more than it owed, which nobody could count.
- The privacy matrix: the command for every role, on each difference its world holds: a debit nobody asked for, a payment of another sum, one still held, a fee, a refund, a payout; its reason planted, for finance and administration alone.
