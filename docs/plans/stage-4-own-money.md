# Stage 4, repairs: what Mon Bro puts at the partner itself

Its sources: spec §15 (each buyer's money is that buyer's), §16 (the journal, "separately agreed accounts"); T34, T38, T40, T42, T43; FQ21, FQ127, FQ128, FQ149; `docs/plans/stage-4-posting-rules.md`, `stage-4-corrections.md`, `stage-4-contract.md` ("Statements").

## 1. The rule

The partner holds one account for everyone: what buyers paid, what's owed back to them, and what shops wait for. A loss that Mon Bro bears, or a fee the partner took, leaves that account and is nobody else's. Until Mon Bro puts as much back, the account holds less than it owes, and a payment made from it would use another buyer's money (T38, FQ128).

So:
- **Mon Bro's own money is in the journal,** in an account of its own, `own_funds`. It comes in by a transfer to the partner, never by a payment, a refund or a payout.
- **Only two people put it there** (FQ127): a correction about money that came in and that nothing of ours explains, with a proof of where it came from.
- **What isn't covered yet is said,** and it holds the one sale it's about, never another's.

## 2. In two pull requests

**A, the journal** (`packages/domain`, one migration). Nothing calls it yet.
- `posting.ts`: the account `own_funds`, which grows by its credits, and the event `own_money_in`, outside any debit: the partner holds as much more, and it's Mon Bro's.
- The migration: that kind and that account; nothing but `own_money_in` moves `own_funds`; its entry has those two lines and no other; a correction of the kind `own_money` posts it, approved by a second person, about all of money that came in and that is about nothing of ours, on a line of the partner's (`other`) or on none (`off_statement`, `stage-4-off-statement.md`), with a proof, read as the commit leaves it, and once for a movement: more that comes later under the same reference of the partner's isn't Mon Bro's by itself. It counts among the day's corrections (`app.account_move`), as the others do.
- One word more in what a case's preview may say still holds the shop's money, `loss_to_cover` (`app.case_decision_preview`): part B says it, and needs no migration of its own.
- **It pays nobody.** Neither a loss nor a fee takes from `own_funds`: what's left to cover is the difference between them, read when it's needed. So what was put in and what was borne both stay as they were (T40).

**B, its use:** the correction in the contract, the API and Studio; what's left to cover, in Finances and À traiter; and the sale that waits for it. What two people named as Mon Bro's own is then settled, so the same line compared again opens nothing, and more under its reference opens a difference about the rest alone. Its section is written with it.

## 3. Defaults, until the founder answers FQ149

- The founder, or whoever has the administration or finance role, makes the transfer from Mon Bro's bank or mobile money account to the partner, once Studio says how much is missing. Two people then settle what came in.
- A shop whose sale was taken back by the partner, when the loss is Mon Bro's and before its payout, is paid once Mon Bro has put that money back. Today its share is freed as soon as the loss is approved (`stage-4-corrections.md` section 5): part B changes that.
- A fee, or a loss about no sale that waits, holds nobody's payment. The account is short of that sum meanwhile, and Studio says so.
- Mon Bro may put more than it owes, ahead of time: what's over covers what comes next, the oldest first.

**What it doesn't do: take any of it back.** No entry lowers `own_funds`. What was put in too much stays for what comes next; a wrong approval, or a sum Mon Bro would withdraw, needs an entry of its own, to be written when a partner's contract says how money leaves its account (FQ21).

## 4. Tests

- `packages/domain/src/money/posting.test.ts`: the event's two lines; refused on a debit, or for no sum; and in the generated histories, on books of its own: after each entry the account is what Mon Bro put in and nothing else, every law that was there stays, the partner's account is what the partner's own events say with it, and once everything is settled only fees, losses, unexplained money out and Mon Bro's own are left.
- `tests/src/db/corrections.test.ts` "what Mon Bro itself puts at the partner": all of it, by its own entry, on a proof, by two people, with a line or with none; not money that left, a part, more, one of two alike, one our books have too, more under a reference that was counted once, nor a movement of a known kind; nor a sum changed after the approval; no other entry moves `own_funds`, and its own moves nothing of a buyer's or a shop's; the day's corrections count it.
- `tests/src/db/case-corrections.test.ts`: a case never decides it.
- `tests/src/db/disputes.test.ts`: a case's preview may say `loss_to_cover`, and no word that isn't a reason.
- Each rule of the migration removed on purpose, one at a time: a test catches each.
