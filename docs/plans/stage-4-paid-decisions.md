# Stage 4, api slices 8d and 8e: a decision for the buyer once the shop's payout has left

Its sources: spec §16, §17, §19; ux §16 (M18, M19), B28, B30, S07, S10; F14; T1, T9, T24, T32, T34, T38 to T42, T54, T55; FQ71, FQ126, FQ128; ADR-057, ADR-077; `stage-4-api.md` section 8; `stage-4-disputes.md`; `stage-4-settlements.md`; `stage-4-contract.md`.

Until now a case could only be decided for its buyer while the partner still held the shop's share. These two slices finish FQ128: once the shop has been paid, it owes that money, and the buyer's refund waits for it.

| Slice | Branch | Migration | What it adds |
|---|---|---|---|
| 8d | `api/st4-paid-decisions` | 0068 | The payout is confirmed: the decision applies at once, and the shop owes |
| 8e | `api/st4-waiting-decisions` | 0069 | The payout is on its way: the decision is recorded, and applied on the partner's word |

They were one slice in `stage-4-api.md` until this plan. They're two because the second needs a job, a table and races of its own. The statements become 0070 and the measures 0071.

## 1. What a decision to give back does, by where the shop's share is

| The sale's share (`saleMoney`) | Given back |
|---|---|
| At the partner: waiting, held or payable, or none | As today: taken out of it, and the refund leaves |
| `paid`: its payout is confirmed, with nothing in doubt | 8d: the shop owes what it was paid; the refund waits for it |
| `in_payout`: sent, to be verified, or confirmed then contradicted | 8e: recorded, applied on the partner's word. In 8d: not open yet, as today |
| At the partner, but a payout refused may have been paid after all, or the partner's word about one isn't read yet (`payoutUnsure`) | 8e, the same: nobody knows yet where the money is |

« Supplied as agreed » is always open: it moves nothing.

## 2. The shop's debt (8d)

**`app.shop_debt`:** its reference, which the shop quotes when it gives the money back; the partner, its environment and whether it's made up; the sale and its debit; what's owed; when the whole of it came back; the case that decided it. It never changes but for that hour. `app.shop_debt_return` has one row for each movement that brought some of it back, and `app.debt_left` says what's still owed: the debt less every return nobody denies (section 4).

- **How much:** what the partner paid out for that sale, fees included, less what the shop already owes for it: the domain's `paid_share_owed_back`, whose `kept` it is. No amount is typed (T43).
- **The journal** (T40): the debt's entry names the debt, and each return's entry names that return. At each commit, for one debit, what its debts still miss is the journal's `merchant_receivable`.
- **It belongs to its order:** it changes only under the order's lock, so ADR-077's list gains no row.
- **Never taken from the shop's next payouts by itself** (FQ128; FQ21, FQ22 for the partner's contract).
- **The case that decided it is about that same debit,** which the database checks from the debt. That the case was decided for its buyer, it checks from the case (`money_given_back`): slice 9 makes debts no decision made.

## 3. The refund that waits (8d)

- **`refund.waits_for`** names the debt. Such a refund is `due`, has no job, and reads `awaiting_recovery`: never on its way, never late, and in none of S10's « to be checked ».
- **It can't leave before the whole debt is back:** `mayLeave` says no while `app.debt_left` says anything's left, and the database refuses the instruction. Other buyers' money never pays it. Stage 5's push that a refund is on its way reads `awaiting_recovery` again just before it's sent.
- **Once it's back,** the refund's job is due at that moment. FQ126's 24 hours run from then, since nobody could send it before.
- **Made again** after a refusal, it keeps the debt's name, which is whole by then.
- **A payment taken back meanwhile** cancels it, as any refund nobody was sent: the buyer has their money. The debt stays, and what the shop gives back covers part of what the partner took.
- **The refund can be nothing while the shop owes:** when the partner had taken the payment back already, all of the share covers that.

## 4. The money comes back (8d)

The partner tells of a repayment by a message, `repayment`, under the debt's reference. It's the only evidence there is (T34): nothing here asks for it, so there's nothing to ask about. It counts when all of this holds: confirmed, in francs, the debt's partner, environment and merchant, and no more than what's still owed. Several may make the sum, each counted once by the partner's own reference. One the partner says is on its way (`pending`) counts for nothing, and neither does one it says failed.

Anything else is kept `unread`, for a person and the statement (slice 9): more than is owed, another shop's, one for a debt already whole, a reference nobody knows (one on its way says nothing yet, whatever it names).

**When the partner says otherwise of the same movement** (`app.repayment_denied`): another end, sum, shop, currency or reference, that it was taken back, or, once it was counted, a code nobody mapped. Then none of it counts, from the moment the second message arrives and before anyone reads it. The first may be the wrong one, so both are for a person.
- Not counted yet: it never is.
- Counted already: the shop owes it again, in its case, in M18 and in Studio, and a refund that hadn't left waits again. The journal keeps the entry it made, which slice 9's correction settles.
- The refund had left, or the case had ended: neither is undone. The shop reads that it owes again, and can't write in a case nobody follows any more (`can_add`).

**A code nobody mapped, told before the partner confirms,** is a doubt that its next word settles: confirmed, it counts. Told after, it says otherwise, as above.

**A message nobody could apply is a difference** (0070), with the debt it names: more than is owed, another shop's, or one that says otherwise. The refund goes on waiting, and « À rendre » says the sum.
- What was counted and then denied counts again once two people settled so (0072 `app.repayment_denied`, `app.debt_left`); the refund's job and the case's end are then due again.
- What was never counted, because a message said otherwise first, counts once a statement has it (0074; `stage-4-corrections.md` section 6).
- More than is owed stays open: that money is the shop's, at the partner, which alone can give it back.
- FQ126's 24 hours run from the first time the whole was back (`returned_at`), so a refund whose money was denied, then settled, may read as late a little early.

When the sum is whole: the refund's job, and the case's end.

## 5. Its case (8d)

The server opens a `money_recovery` beside the decision, about the debt (`support_case.debt_id`), as it does for a payment taken back.

- **It has no shop's side of its own.** The shop reads one case, the one that was decided, with what it owes and the reference to give (`BranchCase.debt`), and it may write there until the money is back (`can_add`). An appeal is answered there as well, whenever it comes: contesting moves no money.
- **Studio writes to the shop from it,** and the words land in that same case: `can_ask_shop` moves from the decided case to it. A step on either takes both cases' locks, the decided one first, before the order's (ADR-077).
- **Nothing is decided in it** (`can_decide` false). It ends by itself once the debt is whole, with the step `money_returned`. What's said to the shop afterwards is the decided case's alone, and the words of the ended one stop at its end.
- **One payment may have two:** one for what the partner took back, one for what the shop owes. Each keeps to its own.

## 6. Who reads what (T9)

- **The buyer:** that their refund waits (`awaiting_recovery`), and nothing of the shop's debt, its sum or its reference. Their payment still leads to the resolved case until the refund leaves.
- **The shop:** the debt in its case, whole (`owed_xof`) and what's left to give back (`left_xof`), so that no screen takes a sum away (T38), for whoever may open that case; in M18, for whoever reads the branch's money. Never that a refund waits, nor the buyer.
- **Studio:** both, under the case, and the refund in S10.

`to_return_xof` adds up what's left of the debts that aren't whole, which `debts` lists, each with its sum and what's left of it. What still goes back to its buyers (`to_give_back_xof`) leaves out a refund that waits, since the debt says that sum already, and counts it once the debt is whole.

## 7. The preview

`case_decision_preview` gains what the shop would owe. A payout confirmed, refused or contradicted between the preview and the decision changes a sum or an end, so the preview is stale (`PREVIEW_STALE`): the operator reads the new one. When nobody knows where the money is any more (section 1's last two rows), giving back is still offered since 8e, and says that it would wait (`waits_for_payout`), with the sums if the shop was paid: what was previewed before is stale, though its sums may be the same.

## 8. A decision that waits (8e)

- **Recorded:** `app.waiting_decision` keeps the preview, the words for the buyer and for the shop, the reason, what became of the product, who decided and when. The case keeps its state; Studio's history has `decision_recorded`, with `money.decision_waiting`. Neither the buyer nor the shop reads anything new.
- **Meanwhile** nothing more is decided there: `can_decide` false, another decision, a resolution or an appeal's answer STATE_CONFLICT. Studio may still write to the shop, and add notes and proofs; but it asks the shop nothing, since a question gives two days to answer (FQ128) and the decision may be applied before.
- **The partner's word commits first,** whatever ends the doubt: confirmed, refused, or a refused one's difference settled (slice 9), and whether it came in a message or in the record we asked for. It makes a job due for each decision that waits on a sale of that payout, `case_decision.apply`, which locks the case first, then its order (ADR-077), and reads where the share is again (section 1): still in doubt, it goes on waiting for the next word, and looks again by itself every hour.
- **Applied,** by the same code as a decision made then, with the operator's words. It's resolved at that moment, and the sums are what the journal says then: the decision was to give all of it back, wherever it was.
- **The dispute stays open until then,** so a sale whose payout was refused is held again before anything else can pay it.

## 9. Order

1. 0068, then the debt, the refund that waits, and the repayments (`money/shop-debts.ts`), tested at the database and in the money tests.
2. The decision and its preview, then the case and its two sides.
3. The reads: the case for each of the three, the buyer's payment, S10, M18.
4. The privacy matrix, the generated runs, the samples for the app and web lanes.
5. 8e on top, in its own branch.

## 10. Tests first

- `tests/src/db/shop-debts.test.ts`: what the database refuses: a debt that isn't the journal's sum, one changed or deleted, a return counted twice or past the debt, a refund sent before the debt is whole or that forgets it, an open debt without its case.
- `tests/src/money/shop-debts.test.ts`: decided a second after the payout's confirmation; the refund that waits and never leaves, whatever job or operator tries; a return in two parts, one twice, one too large, another shop's, another reference, one in a wrong currency; one the partner then says otherwise of, in seven ways and at each moment (section 4); then the refund's own way to the end, late 24 hours after the money came back and not before.
- **With a payment taken back:** before the decision, between it and the return, after the refund left.
- **Races** (F14): the decision against the payout's confirmation, a return against the refund's job, two returns at once, the shop's words against the case's end.
- `tests/src/support/paid-decisions.test.ts`: the preview, the decision, both cases and their words, for each role; the shop's appeal against it and the buyer's, which move nothing; a payout the partner contradicts, before and after the preview.
- `tests/src/money/debt-random.test.ts`: decisions, payouts, repayments in parts and payments taken back, in any order drawn from a run's number: at each step the shop reads what it owes, no refund leaves before its money, and in the end every franc is somewhere.
- The privacy matrix: a shop that owes and has given a part back, its owner and its finance, its buyer, every other shop and buyer, and Studio's three roles. How much is left is read by that shop's owner and finance and by Studio, never by its buyer; the partner's reference of it, and the debt's own ids, by nobody.
- `tests/src/db/upgrade.test.ts`: the previews, refunds and cases made before 0068.
- 8e: every way the partner's word can end, the decision against it at the same instant, the worker stopped between the two, and the payout refused then paid. In the privacy matrix, the words of a decision that waits: the buyer's are read by Studio alone, the shop's and the reason by nobody until it's applied, and neither side's case says there is one.
