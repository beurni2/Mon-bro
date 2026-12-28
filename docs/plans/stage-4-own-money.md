# Stage 4, repairs: what Mon Bro puts at the partner itself

Its sources: spec §15 (each buyer's money is that buyer's), §16 (the journal, "separately agreed accounts"); T34, T38, T40, T42, T43; FQ21, FQ127, FQ128, FQ149; `docs/plans/stage-4-posting-rules.md`, `stage-4-corrections.md`, `stage-4-contract.md` ("Statements").

## 1. The rule

The partner holds one account for everyone: what buyers paid, what's owed back to them, and what shops wait for. A loss that Mon Bro bears, or a fee the partner took, leaves that account and is nobody else's. Until Mon Bro puts as much back, the account holds less than it owes, and a payment made from it would use another buyer's money (T38, FQ128).

So:
- **Mon Bro's own money is in the journal,** in an account of its own, `own_funds`. It comes in by a transfer to the partner, never by a payment, a refund or a payout.
- **Only two people put it there** (FQ127): a correction about money that came in and that nothing of ours explains, with a proof of where it came from.
- **What isn't covered yet is said,** and it holds the one sale it's about, never another's.

## 2. In two pull requests

**A, the journal** (`packages/domain`, one migration). Nothing calls it before B.
- `posting.ts`: the account `own_funds`, which grows by its credits, and the event `own_money_in`, outside any debit: the partner holds as much more, and it's Mon Bro's.
- The migration: that kind and that account; nothing but `own_money_in` moves `own_funds`; its entry has those two lines and no other; a correction of the kind `own_money` posts it, approved by a second person, about all of money that came in and that is about nothing of ours, on a line of the partner's (`other`) or on none (`off_statement`, `stage-4-off-statement.md`), with a proof, read as the commit leaves it, and once for a movement: more that comes later under the same reference of the partner's isn't Mon Bro's by itself. It counts among the day's corrections (`app.account_move`), as the others do.
- One word more in what a case's preview may say still holds the shop's money, `loss_to_cover` (`app.case_decision_preview`): part B says it, and needs no migration of its own.
- **It pays nobody.** Neither a loss nor a fee takes from `own_funds`: what's left to cover is the difference between them, read when it's needed. So what was put in and what was borne both stay as they were (T40).

**B, its use,** with no migration: the correction, what's left to cover, and the sale that waits for it (sections 3 and 4).

## 3. Naming it: a correction of its own

`own_money`, « Argent de Mon Bro » (`services/api/src/money/corrections.ts`, `correction-records.ts`), beside the kinds of `stage-4-corrections.md` section 2 and with their rules: a proposal, a second person, one that goes out of date when the difference changes.

**When it's offered,** all of these at once:
- the money came in, and nothing of ours is about it: a transfer with a line that names nobody (`other`), or a day that began with more than the last one ended with (`off_statement`);
- it's for the whole sum, and nothing was counted as Mon Bro's under that reference before. More that comes later under the same one opens a difference about the rest alone;
- a proof is attached: the transfer's, or the partner's written answer. Without one, the choice is there with what it lacks;
- the statement of each day until then is here and compared: one that misses may explain it (`nothingElseCame`, `services/api/src/money/differences.ts`);
- no open difference says that the partner lacks a payment our books have, or what a shop gave back: this may be that very money, under another name.

**Beside it, our side may stand,** « Nos comptes sont justes », on a line as with none, and once the same is true: our books have that money already, or it isn't ours to have. Before that, nothing may be said of it, not even our side: it would be closed for good, and what Mon Bro really put there would have to be sent again. The difference's page says when the choices come. More that comes later under a reference already named has our side alone.

**Its proof says which.** Once two people have kept our side of a payment the partner lacks, or of money it took, what comes in may be that very money or Mon Bro's own, and nothing in the accounts can tell. That's why each needs a proof, why another person reads it, and why the choice says what the proof must show.

Money the partner has as a payment, a refund or a payout never is: it goes back to whoever paid it, or is settled as what it is. A partner that shows Mon Bro's own transfer as a payment is for its contract to say (FQ21).

**What it does.** One entry, `own_money_in`. The same line compared again then opens nothing, and one the partner takes back opens a difference about what left.

**When our side was kept of money the partner put there by mistake,** and it takes the same sum out again on a line of its own, that's not lost: our books never had it. Only our side is offered then, once (`mayBeGone`, `kept-ours.ts`); as much that leaves later is a fee or a loss like any other.

## 4. What's left to cover, and who waits

`services/api/src/money/own-funds.ts` reads it from the journal whenever it's asked, and keeps nothing:
- **`to_cover_xof`** is what Mon Bro bore, fees and losses, less what it put in; never less than nothing, and absent when there's nothing. Finance and administration read it on the statements' page and among what's to see to, with how to do it, and not to do it twice. It names nobody.
- **What the partner takes out again counts no more,** as soon as a statement has a line that says it left, or was taken back, under the same reference as Mon Bro's transfer, and before anyone settles that difference: the money isn't there. When more left than Mon Bro had put there, two people may write all of it off: it then counts once, as what Mon Bro bears.
- **Covered the oldest first.** What was put in covers what was borne in the order it was posted, so each loss has its moment, whatever comes after it.
- **A sale waits with the reason `loss_to_cover`** while a loss of its own payment isn't covered: the partner took that payment back, or gave its buyer back more than we asked, and two people said that Mon Bro bears it. A fee holds nobody, nor does a payout made twice: that loss is about no payment. Another sale is never held for it.
- **It ends by itself,** when Mon Bro's money is approved: nobody releases it by hand (T43).
- **The proposal says so** (`frees`, `still_held_by`): the page tells whoever approves the loss that the shop's share stays blocked until Mon Bro has put that money back, unless what it put in ahead covers it.
- **Its shop reads « Mon Bro vérifie cette vente avec le prestataire. »,** as for any difference (`partner_difference`), and so does support in a case about it: who bears a loss is between Mon Bro and its partner (`saidToOthers`, `shares.ts`).
- **A dispute of that sale is still decided** meanwhile, and its preview says that the shop's share waits for this too.

The hold reads `losses_allocated`, `partner_fees` and `own_funds` alone, through the migration's index.

## 5. Defaults, until the founder answers FQ149

- The founder, or whoever has the administration or finance role, makes the transfer from Mon Bro's bank or mobile money account to the partner, once Studio says how much is missing. Two people then settle what came in.
- A shop whose sale was taken back by the partner, when the loss is Mon Bro's and before its payout, is paid once Mon Bro has put that money back. Until then its share was freed as soon as the loss was approved (`stage-4-corrections.md` section 5).
- A fee, or a loss about no sale that waits, holds nobody's payment: so does money that left on a line that names nothing of ours, even if it was really some payment's. The account is short of that sum meanwhile, and the next payouts are made from what's there, so Studio says how much until it's put back.
- Mon Bro may put more than it owes, ahead of time: what's over covers what comes next, the oldest first.

**What it doesn't do: take any of it back.** No entry lowers `own_funds`. What was put in too much stays for what comes next; a wrong approval, or a sum Mon Bro would withdraw, needs an entry of its own, to be written when a partner's contract says how money leaves its account (FQ21).

**Two limits, until a partner's contract is known (FQ21):**
- A transfer of Mon Bro's that bounces, whole or in part, leaves a difference that only « Nos comptes sont justes » answers, on the partner's writing: no entry takes that sum out of `own_funds`, so the two sides of the account keep that gap. What's left to put counts it all the same. One that bounces with no line of its own, or under another reference, is money that left for nothing of ours like any other: it counts once two people have written it off, and until then its difference says that the account is short.
- A loss that the partner gives back later is money in, about the payment it took: until then, and after it, what Mon Bro has to put back for that loss stays as it was, so it may have put in more than it needed. That covers what comes next.

## 6. Tests

- `packages/domain/src/money/posting.test.ts`: the event's two lines; refused on a debit, or for no sum; and in the generated histories, on books of its own: after each entry the account is what Mon Bro put in and nothing else, every law that was there stays, the partner's account is what the partner's own events say with it, and once everything is settled only fees, losses, unexplained money out and Mon Bro's own are left.
- `tests/src/db/corrections.test.ts` "what Mon Bro itself puts at the partner": all of it, by its own entry, on a proof, by two people, with a line or with none; not money that left, a part, more, one of two alike, one our books have too, more under a reference that was counted once, nor a movement of a known kind; nor a sum changed after the approval; no other entry moves `own_funds`, and its own moves nothing of a buyer's or a shop's; the day's corrections count it.
- `tests/src/db/case-corrections.test.ts`: a case never decides it.
- `tests/src/db/disputes.test.ts`: a case's preview may say `loss_to_cover`, and no word that isn't a reason.
- Each rule of the migration removed on purpose, one at a time: a test catches each.
- `tests/src/money/own-money.test.ts`: when it's offered and when it isn't, with each condition alone; two people and a proof; what the same line, more of it, or its return then says; what's left to cover after a fee, a loss, both and more than both; the sale that waits, the oldest first, and is paid by the next payout once it's covered; a shop's own reading.
- `tests/src/money/statement-random.test.ts`: among the made-up weeks, Mon Bro puts money in, before or after what it bears. In the end the two accounts agree, and no shop was paid for a sale before Mon Bro had put back what it lost of it.
- `apps/studio/e2e/own-money.spec.ts`: both places that say how much, the sale that waits, and the correction from its proof to its approval.
