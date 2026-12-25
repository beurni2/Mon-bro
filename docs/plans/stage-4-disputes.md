# Stage 4, api slice 7: cases about a payment

Three pull requests, since one would be too much for a review. This file is the plan of the three; sections 1 to 6 are 7a, as built, and 7 and 8 are 7b.

| # | Branch | What | Migration |
|---|---|---|---|
| 7a | `api/st4-disputes` | A buyer's case about a payment, the money it holds, the shop's side and the shop's own cases, Studio's reading and writing | 0062 |
| 7b | `api/st4-decisions` | A decision about a shop's money, previewed then made; both appeals | 0063 |
| 7c | `api/st4-recovery` | A payment taken back: the server's case and the shop's; Studio's proofs | 0064 |

What needs a payout already sent (a shop's debt, a decision that waits for the partner, a case about a payout) comes with the payouts (slice 8b); an approved correction, with slice 9. The payout account's migration becomes 0065, and those after it move by two.

Sources: spec §17, §19, §32; ux B28, B30, M19, S07; T1, T6, T7, T9, T13, T14, T24, T34, T42, T43, T54; F14's first half; FQ71, FQ72, FQ125, FQ128; ADR-057, ADR-077; `stage-4-api.md` section 8; `stage-4-contract.md` section 2.

## 1. 7a: what it gives

| Piece | File |
|---|---|
| A case's payment and problem; the shop's side, its steps and photos | `db/migrations/0062_disputes.sql` |
| The buyer's case about a payment | `services/api/src/support-cases.ts`; what may be reported, `problemsOf` in `services/api/src/money/payment-reads.ts` |
| The shop's side: its row, its steps, what it reads | `services/api/src/shop-side.ts` |
| M19: the list, one case, a new one, an answer | `services/api/src/branch-cases.ts` |
| S07: a case's money, writing to the shop, a date for news | `services/api/src/studio-cases.ts`, `studio-support.ts` |

## 2. Two sides, two records

**A case is one row for Studio, `app.support_case`, and the shop's side is another, `app.branch_case`,** with its own id, reference, state, steps and photos. The shop's reads never touch the buyer's tables, and the buyer's never touch the shop's, so neither can show the other's words by a mistake in a filter (T9). Studio's history joins the two, by one order of steps.

- A case about one of the four problems with a shop (`not_supplied`, `asked_more`, `defective`, `different`) opens the shop's side at once, with the problem in our words and nothing that says a customer wrote.
- A case the shop opens has a side of its own and no buyer.
- The other problems (`not_confirmed`, `refund_missing`, `other`) have no shop's side, and hold nothing.
- A payment has one open case of each sort at most, the shop's and anything else (FQ130), by two partial unique indexes. `caseAbout` names the one about the shop first.

## 3. What holds the money

**A dispute holds its order's share while the shop's side reads `open` or `in_review`.** Nothing is written on the order: `shareOf` reads it, under the order's lock when it matters, so a payout being sent at the same moment either has the sum or doesn't (F14). The hold is this order's alone.

- Opening takes the order's lock, then reads the payment as it is: a problem it doesn't have now is refused.
- Every later step on a case takes the case's lock, then its order's, then reads the clock (T1, T24): an appeal, a message, an answer, Studio's reads and steps.
- An appeal is refused while another case goes on that it would have waited for to be opened (FQ71, FQ90, FQ130): the buyer's words belong in that one.
- The share's reason is `dispute`, beside any other.
- A case about a sale with no final price yet holds nothing until there is one, and holds it from then.

## 4. What a buyer may report

`problems` on a payment, the likeliest first. While a case about the shop is open there are none (`case_id` leads there); while one about anything else is, only the shop's four, when the payment has them (FQ130):

| The payment | Problems |
|---|---|
| Waiting for the partner, less than ten minutes | `other` |
| To be verified, or failed | `not_confirmed`, `other`; and the shop's four between them when its order rests on it and the partner's answers disagree since |
| Money owed back and not confirmed | `refund_missing` first |
| It pays for an order that's still on | `not_supplied`, `asked_more`, `defective`, `different`, `other` |
| Anything else: taken back, ended and given back | `other` |

## 5. Who reads and does what

- **The buyer** (B30): their case with its payment, by our reference; Mon Bro's words; a date for news. Never that the shop was written to, nor what it answered.
- **The shop** (M19), at that branch alone (T20): an owner reads every case; a manager those about a sale, a dispute, a payment taken back or a restriction; a finance role those about a payout, of which there are none yet. A case of the branch that isn't theirs to read is missing; staff who may read none are refused.
- **A question** gives the shop two days by the server's clock. An answer after that still counts until the decision.
- **A shop's case** is about a sale whose final price is set, or the restriction in force. One open case for each, a dispute included.
- **Studio:** finance joins the four operations of S04, for the cases about money alone (`payment_problem`, `shop_sale`; later `money_recovery`, `shop_payout`): another kind is missing to it. Support and administration read every kind. A case about one of the four problems isn't resolved by hand (7b decides it); any other is, by an administrator.
- **What was done through a buyer's account** (S04) is in the history of whoever may open an account, never in finance's.
- **The shop's share** in its case is what the journal holds for it, and none once the money went back.
- **The money of a case** (S07) is the payment's own, by our references: support reads it too, and not the partner's references.
- **« Finances » in À traiter** counts these cases for whoever reads no other.

## 6. Tests

- `tests/src/support/payment-cases.test.ts`: opening each problem in each state of a payment, the hold, its end, twice, stale and refused; a dispute beside another case (FQ130); an appeal beside a newer case; the races of two openings, of an opening and an appeal, and against a payment taken back; Studio's clock after its wait; what finance reads.
- `tests/src/support/branch-cases.test.ts`: each role of the branch, another branch's, another shop's; a question, its two days, an answer before and after; a shop's own cases, a suspended branch's included; its share before the price and after the money went back; a write sent again once the grant ended; the photos.
- `tests/src/db/disputes.test.ts`: what the database refuses by itself.
- The privacy matrix and its scanner: the new routes for every role, with planted words, photos and references on each side.

## 7. 7b: a decision, previewed then made

| Piece | File |
|---|---|
| Previews, a case's decision, the shop's appeal | `db/migrations/0063_decisions.sql` |
| The preview, the decision, the answer to a shop's appeal | `services/api/src/studio-decisions.ts` |
| What a decision moves, in the journal | `wouldGiveBack` and `giveBack` in `services/api/src/money/paid-orders.ts`; `bornByShare` in `money/payment-word.ts` |
| The shop's side of it: decided, looked at again, contested | `services/api/src/shop-side.ts`; its states in SQL, `side-state.ts` |
| « Contester cette décision » (M19) | `appealBranchCase` in `services/api/src/branch-cases.ts` |

**Two ends, an administrator's alone** (FQ71, FQ128). `supplied_as_agreed`: the case no longer holds the sale's money, and FQ125's 48 hours start again from the decision when it's later than the pickup. `given_back`: all that the payment still holds for the order is owed back to its buyer; the order ends (`dispute`), unless the product was handed over: that sale took place, and only its money goes back. The refund then leaves by itself (slice 6). Nobody types an amount.

- **The preview** says what each end would move, from the journal, under the locks. It's its operator's, for ten minutes, and decides once. The decision reads everything again under the same locks: an amount, or what else would still hold the money, that isn't as previewed answers PREVIEW_STALE, and nothing is written. The database refuses by itself a decision without its own preview, and money said to be given back that's still kept for the shop.
- **`still_held_by`** lists the sale's own reasons (`refund_open`, `partner_difference`, `payment_reversed`). What holds every sale of the shop, such as a restriction, isn't there: it counts once the 48 hours are over.
- **Giving back is open once the shop was heard:** asked, and it answered or had its two days. A question that a decision cut short is asked again.
- **A product handed over** has its fate said with it, `returned` or `never_received`; one that wasn't has none.
- **The order of refusals:** the policy, `If-Match`, a preview that isn't one's own (NOT_FOUND naming `preview_id`), nothing to decide (STATE_CONFLICT), `product` (INVALID_REQUEST), then PREVIEW_STALE.

**The buyer's appeal** against `supplied_as_agreed` opens the shop's side again, and it holds the money again. The shop reads that Mon Bro is looking at it again, and never why (T9). Its answer either keeps the decision, which the shop reads in the same words, or gives the money back, which answers the appeal and takes the first resolution's place.

**The shop's appeal,** once, against `given_back`, moves nothing and is on its side alone: the buyer's case stays `resolved` with the time it had, and nothing they read or are told moves. Studio reads the case as `appealed` until it answers: `studioState`, in its queue, its count and the payment's link. S04's account pages keep the account's own state: a shop's appeal is no reason to open its customer's (T13).

**Two cases about one sale** may each be contested at once: one found supplied as agreed that its buyer contests, one given back that its shop contests. So the rule of one open dispute for a sale counts `open` and `in_review` alone.

**What waits for later:**
- A decision while a payout is on its way, and one after it: slice 8b.
- With a price below what was paid, whose difference already went back, a payment that the partner then takes back whole leaves that difference to settle: slice 9.

## 8. 7b's tests

- `tests/src/support/decisions.test.ts`: the preview at each step of a sale; both ends before the price, after it and after the handover, with the refund sent to its end; a payment taken back before and after; the shop asked, its two days; the preview another's, used, late, moved; the same key twice and two administrators; the handover at the same instant, in both orders; the clock read after the locks; both appeals, alone, at once and about two cases of one sale; what each side and each role reads, at every step.
- `tests/src/db/disputes.test.ts`: what the database refuses by itself.
- The privacy matrix: the four new operations for every role; a case decided, one contested by its shop while its buyer reads theirs, and one that its buyer contests while the shop reads its own.
