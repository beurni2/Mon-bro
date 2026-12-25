# Stage 4, api slice 5b: what a buyer and Studio read of a payment

`api/st4-payment-reads`, after `api/st4-payments`. Migration 0060, seven operations of the contract, and a line in Studio's overview. Its sources: spec §11, §13, §15, §16, §19, §27, §32; T1, T6, T7, T9, T13, T33, T34, T35, T38, T41, T43, T44, T55, T56, T72; FQ25, FQ125; ux B28, S01, S09; `docs/plans/stage-4-contract.md` section 1.

## 1. What it gives

| Operation | Who | File |
|---|---|---|
| `listMyPayments`, `getPaymentAttempt`, `checkPaymentAttempt` | the buyer | `services/api/src/money/payment-reads.ts` |
| `listStudioPaymentsToCheck`, `searchStudioPayments`, `getStudioPayment`, `checkStudioPayment` | finance, administration | `services/api/src/studio-payments.ts` |
| `getStudioOverview`, its « Finances » | the same two roles | the same |
| The shop's share of an order | inside `getStudioPayment` | `services/api/src/money/shares.ts` |

One query reads a payment for everyone (`paymentRows`), with its order, its debit and what the journal says of that money. Each audience then takes its own fields from the row, and the projections' whitelists hold them to it (T9).

No environment has a payment partner yet. Until `api/st4-money-script`, these reads answer empty lists on `dev`, and the overview has no « Finances ».

## 2. How a payment reads

- **Its state is worked out at each read** (T1, T55). A payment still `pending` ten minutes after it started reads `to_verify` (FQ25), whatever the worker has done.
- **Its sums are the journal's,** never the sum asked: what the partner took, what it gave back on its own word, what's still owed, and what it took back.
- **`has_place`** says that this payment pays for its order. A second debit, a late one and one of another sum are confirmed or in check, and never a place (T35).
- **What's left to pay at the shop** is said only while the order is successful, priced and not handed over: nothing after a full payment, else the final price less the deposit.
- **A debit nobody asked for** has no buyer, so no buyer finds it. Studio reads it without an order.
- **What later slices fill:** `refunds` (slice 6) and `problems` (slice 7) are empty lists. What's owed is said already.

## 3. The shop's share

Where the shop's money of one order is, worked out at each read and stored nowhere, so nothing releases it by hand:

| The order | The share |
|---|---|
| Is still open | `undecided`, 0 |
| Leaves nothing for the shop | `none`, 0 |
| Isn't handed over yet, or was less than 48 hours ago (FQ125) | `waiting`, with the time it could be paid once it's handed over |
| Has a reason that holds it | `held`, with every reason |

- **An order's own reasons** hold it at once, even within the 48 hours, and lift by themselves: what the partner took back, until it's settled who bears it (slice 9); its answers in disagreement; money of the order still owed to its buyer, a second debit's included.
- **The shop's own reasons** count once the 48 hours have passed: no verified payout account, or a shop Studio hasn't approved or has restricted. No shop has a payout account before slice 8a, so every share whose time has come is held for that until then.
- **The 48 hours are one value for every order today.** FQ125 has them written in each order's terms, so a change never touches an order already made. No order is sold before Stage 6, so slice 8b, the first to pay on them, writes them there.
- **`payable` and what follows** come with slice 8b. A dispute's hold comes with slice 7.

## 4. « Vérifier le statut »

- **It asks about the same payment** and never starts another (T33, T41): the question of slice 5a (`askPartner`), at most once every 15 seconds, whoever asks. The answer is kept, applied, then read back.
- **A person waits five seconds** for the partner. After that the answer is `unreachable`, and the worker asks again 15 seconds after the question, however far its own next one was: it waits longer than a person does. The partner is called with no transaction open (T24).
- **A second debit** is asked about by the payment it repeats, whose reference it came under. A debit nobody asked for has nothing to be asked by.
- **In Studio, the question carries the operator's name** in the payment's history.

## 5. Studio

- **À vérifier** lists what there's something to settle about: a payment in doubt, or one the partner hasn't answered in ten minutes. What waits for someone here comes first, then the partner's, the oldest first. A page's cursor holds the place its page saw, so a payment settled meanwhile makes no other be skipped.
- **« Finances » in À traiter** counts only what waits for someone here. The server asks the partner by itself about the rest.
- **Recherche** takes one whole reference: a payment's, an order's, an account's, in any case and with its hyphen or without, or the partner's exactly, for any movement it ever named. At most 50 payments, then « more »; at most 60 searches in 10 minutes for an operator.
- **The partner's word stands beside ours,** each with its time. Its messages and answers as they came are read by no route (T13, T56).
- **The audit trail** (0060; T59) keeps who and when for each list, search, read and check, and which payment for the last two. What was searched is never kept.
- **One payment is read at one instant:** the row that each change of it locks first, its order or a debit without one, is held in share while its page is read (ADR-077).
- **Support reads none of it.** A buyer's case about a payment is slice 7's.

## 6. Tests

- **`tests/src/money/payment-reads.test.ts`,** on payments made by the server's own code and the simulated partner, with a clock the test moves: every state, each sum, the ten minutes to the millisecond, paging, each reply of « Vérifier le statut », each trouble in À vérifier, each reference in the search and its limit, each state of the share. Each answer is checked against the contract.
- **The privacy matrix** calls the seven operations as every role, with real payments planted: a paid one, one waiting, a second debit, another sum, one taken back, another buyer's and one nobody asked for. The scanner's whitelists name every field.
- **What changed in the harness** (T58), none of it a check loosened:
    - its partner no longer throws when it's asked, it answers « unreachable », so the two « Vérifier » can be called. So the matrix never sees `answered`; the tests above do;
    - the run makes the simulated partner's books before it starts and drops them after;
    - removing a shop between the tests now removes its paid orders first, since they name it;
    - finance's and the admin's names, and the admin's id, are planted in a payment's history, which these two roles alone read;
    - support's test also pins that no field of the payments' schemas reaches it.

## 7. What it doesn't do

- **No limit on a buyer's presses in all:** each payment that waits can be asked about every 15 seconds, and each question leaves two lines in its history. Limits by account on what a buyer sends come before the pilot, with the others.
- **No payment is started here:** « Payer » is Stage 6's, and `dev`'s script is the next slice's.
- **No export:** the contract has none for payments.
- **A search names whole references only:** there's no search by a phone, a name or an amount (T13).
