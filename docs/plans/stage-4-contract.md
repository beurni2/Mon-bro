# Stage 4, the contract: api slices 2a, 2b and 2c

Written on 25 December 2026 by the api thread, beside the api lane's plan (`docs/plans/stage-4-api.md` section 6). It declares the money's operations in `packages/contracts`, with their examples, so the app and web lanes build on the mock while the api lane builds the routes. Its sources: spec §11 to §17, §19, §27, §30, §32; ux §15, §19, §20; T1, T7, T9, T13, T32 to T44, T54, T56; ADR-009, ADR-076; FQ71, FQ124 to FQ129.

Nothing here serves a request: each new operation is in `services/api/src/routes.ts` `PLANNED`, with the slice that builds it, and answers as a path the API doesn't serve until then.

## 1. Part 1, `api/st4-contract-payments`

Thirteen operations:

| Operation | Method and path | Who | Built by |
|---|---|---|---|
| `listMyPayments` | `GET /v1/me/payments?state=…` | the buyer | `api/st4-payments` |
| `getPaymentAttempt`, `checkPaymentAttempt` | `GET /v1/payment-attempts/{payment_id}`, `POST …/checks` | the buyer | `api/st4-payments` |
| `receiveProviderEvent` | `POST /v1/provider-events/{provider}` | the partner's servers, by their signature | `api/st4-payments` |
| `listStudioPaymentsToCheck`, `searchStudioPayments` | `GET /v1/studio/payments-to-check`, `POST /v1/studio/payment-searches` | finance, administration | `api/st4-payments` |
| `getStudioPayment`, `checkStudioPayment` | `GET /v1/studio/payments/{payment_id}`, `POST …/checks` | finance, administration | `api/st4-payments` |
| `listStudioRefunds`, `getStudioRefund` | `GET /v1/studio/refunds`, `GET …/{refund_id}` | finance, administration | `api/st4-refunds` |
| `reconcileStudioRefund`, `followStudioRefund`, `relaunchStudioRefund` | `POST /v1/studio/refunds/{refund_id}/reconcile`, `/follow-ups`, `/relaunches` | finance, administration | `api/st4-refunds` |

- **No operation starts a payment.** « Payer » comes with Stage 6's checkout; until then the script `money` starts them on `dev` (plan section 3).
- **No command takes an amount** (T32, T43). One makes something, `relaunchStudioRefund`, and only once the partner has said the first gave nothing back.
- **Asking the partner again** (« Vérifier le statut ») is one shape for a buyer's payment, a payment in Studio and a refund: `{ reply, … }`, with `reply` telling `answered`, `unreachable`, `asked_recently` (15 seconds) and `nothing_to_ask` apart. The server waits a few seconds for the partner, holding no transaction (T24), then answers with what it knows. It takes no key: sent twice, it asks at most twice and starts nothing (T41). A refund's takes a reason (spec §30's `reconcile`); a payment's takes none, since it moves nothing and a buyer presses it too.
- **Our state and the partner's word are two fields** in Studio (`state`, `partner`), each with its time (ux §19). A buyer reads ours alone.
- **`confirmed` means nothing is in doubt.** Another sum than asked, or a debit nobody asked for, stays `to_verify` although the partner says it took the money; Studio reads its word in `partner`. Once looked into, it's `confirmed` with its place, or without one and owed back whole.
- **Without a place.** `has_place` is false until a payment is `confirmed`, once it's `reversed`, and for a debit confirmed too late, twice or unasked: `confirmed` without a place is « Débit sans place ». A second debit for one instruction is a payment of its own, with its own reference; Studio's says which it `repeats`.
- **Refunds.** `cancelled` closes one with nothing given back: the partner took the payment back first, or another took its place. A buyer never reads the replaced one: they're owed one sum, once. One the partner refused keeps its amount reserved, in `to_verify`, until it's relaunched or cancelled: safer than section 8 of the api lane's plan, which freed it at once. `can_resend` also asks that the payment still holds the sum: nothing goes back twice when the partner took the payment back meanwhile (T39, T41).
- **Late is one reason among others.** `late` says FQ126's 24 hours passed, counted from `owed_since`, which a refund made again keeps; Studio's `trouble` says why a refund is to be checked. So a refused refund is never said to be late.
- **The sums of a refund** are all given (T38; spec §17): taken, fees, back, owed, taken back by the partner, still refundable. No refund gives fees back until the partner's contract says so. In the list, `refund_state` is the least settled of a payment's refunds, `due` before `in_progress`, so a sum not sent yet is never said to be on its way (T34; the app lane's ask).
- **Who follows a refund** is `assignee`, as on a case, so Studio takes the operator down to a name there as everywhere (its `operators.test.ts` caught another name).
- **A refund that waits for a shop's money** (`awaiting_recovery`; FQ128) is `due`, never late, in the buyer's payment, in Studio and on the case. The decision resolves the buyer's case, so it can be read and contested; the payment still leads to it while the refund waits. What the shop owes is a recovery case of Studio's own (spec §17; section 2).
- **`Payment.problems`** says what a case may be opened for now, so no app works that rule out, and is empty while one is open.
- **What Studio lists** is what needs someone: `listStudioPaymentsToCheck`, bounded, with what's wrong, since when and who acts next (the web lane's ask; studio §9.1). Everything else is found by one whole reference. A shop has no reference: its page and its payouts lead there.
- **The order's own reference** (« Vente … ») is the one its shop reads, in part 2. It's never the payment's.
- **A debit we never asked for** is a payment with no account, no kind, no order and no amount asked, so those fields are optional in Studio's shapes.
- **The shop's share** of an order is in part 1, with every reason that holds it, before any payout exists (the web lane's ask).
- **À traiter's counts** are in `StudioOverview.finance`, beside `queues`: a new queue name would break Studio's exhaustive table. Part 3 adds payouts and differences there.
- **The partner's message** has no body in the contract: its fields are the partner's own. A bad signature answers UNAUTHENTICATED; a provider this environment doesn't have, NOT_FOUND.

**A case about a payment** (B30; spec §17). `SupportCaseCreate` takes the kind `payment_problem` with `payment` (`payment_id`, `problem`) and no subject. `SupportCase` and its summary carry `payment`: our reference, the problem, the product, the shop, what was decided and whether the refund waits. It stands beside `subject`, whose closed type the app reads exhaustively; `resolution.outcome` stays `closed`.
- Until `api/st4-disputes` serves it, the API answers INVALID_REQUEST naming `kind`, or `payment` with another kind, and writes nothing.
- The app refuses a kind of case it doesn't know, so the mock has no example of one yet. Two are written and checked (`fixtures/payments.ts` `PAYMENT_CASES`); they join `getSupportCase`, `listMySupportCases` and `createSupportCase` once the app reads the kind.
- Studio's side of it (S07) is part 2's.

**Changed, all optional,** so no other lane's code breaks: `SupportCaseCreate.payment`, `SupportCase.payment`, `SupportCaseSummary.payment`, `StudioOverview.finance`; and one value more, `payment_problem`, in `SupportCaseKind`.

## 2. Part 2, `api/st4-contract-shops`

Twenty operations. The other half of what was part 2, Studio's payouts and statements, is part 3's (section 3): forty operations were too many for one review.

| Operation | Method and path | Who | Built by |
|---|---|---|---|
| `getBranchFinances`, `listBranchBlockedSales` | `GET /v1/branches/{branch_id}/finances`, `/blocked-sales` | owner, finance role | `api/st4-settlements` |
| `listBranchPayouts`, `getBranchPayout` | `GET /v1/branches/{branch_id}/payouts?state=…`, `…/{payout_id}` | owner, finance role | `api/st4-settlements` |
| `getPayoutAccount` | `GET /v1/merchants/{merchant_id}/payout-account` | owner, finance role | `api/st4-payout-account` |
| `requestPayoutAccountCode`, `changePayoutAccount` | `POST …/payout-account/codes`, `/changes` | owner | `api/st4-payout-account` |
| `listBranchCases`, `getBranchCase`, `createBranchCase`, `addBranchCaseMessage`, `appealBranchCase` | `/v1/branches/{branch_id}/support-cases…` | owner; manager (sales, restrictions); finance role (payouts) | `api/st4-disputes` |
| `writeToStudioCaseShop`, `promiseStudioCaseNews`, `addStudioCaseProofs` | `POST /v1/studio/support-cases/{case_id}/shop-messages`, `/next-news`, `/proofs` | support, finance, administration | `api/st4-disputes` |
| `previewStudioCaseDecision`, `decideStudioCase`, `answerStudioShopAppeal` | `POST …/{case_id}/decision-previews`, `/decision`, `/shop-appeal-answers` | administration | `api/st4-disputes` |
| `createStudioProofUpload`, `getStudioProofUpload` | `POST /v1/studio/proof-uploads`, `GET …/{upload_id}` | support, finance, administration | `api/st4-disputes` |

**The shop's money (M18)**
- **Four sums make « Fonds confirmés »:** ready (a payout still `preparing` included), on its way, waiting, blocked. The app adds nothing up (T32). Once its payout is sent, nothing blocks a sale any more; before, a blocked sale leaves the payout being prepared at once. So no sale is in two sums. What isn't the shop's stands apart: sales without a final price, and what's owed to customers.
- **What the shop owes** (`to_return_xof`, `debts`) is apart too, each with the reference to give: a finance role, who can't open the case, learns it there.
- **What blocks every sale** (`blocked_for_all`: the account, a restriction) is one line, not one per sale. A sale with a reason of its own counts as blocked until its payout is sent; one with only a branch-wide reason, once it would be ready.
- **A sale has its own reference,** which its shop reads and quotes. It's never the payment's, and the payout's lines and a case name it.
- **« Montant réglé »** is the sum of the payouts `paid`, and `listBranchPayouts?state=paid` shows them: a shop can check it line by line. `paid` needs the partner's evidence (T34).
- **By branch, although one account receives them all:** another branch's sums are never in an answer (T20).

**The payout account (FQ129)** is the shop's, so its path names the merchant. It's answered as a network, two digits and whose it is; the number never comes back, not even to who gave it (T13). **Nobody types a name:** `holder` is the owner or the shop, and the server gives the partner the name Mon Bro verified (plan section 9). `holders` says which of the two it has. `payouts_wait_until` is the 72 hours; `changed_at` lets every owner see a change they didn't make. The code goes to the owner's own sign-in number and works for this change alone.

**A shop's cases (M19)** are records of their own, apart from the buyer's:
- **The shop reads** the kind of problem in our words, its sale's terms, Mon Bro's question, its own answers and photos, the decision written to it. **It never reads** the customer's words or photos, nor that there are any, nor a name, a number, a payment's reference, or the buyer's case's (T9). `updated_at` is the last change on the shop's side, so it tells nothing of the customer's.
- **The buyer never reads** what the shop answered.
- **A question** has its deadline from the server, two days (FQ128). An answer after it still counts until the decision, which may come without it, and then ends the wait: `waits` says it, for the count, the list's order and Studio alike.
- **The end:** `given_back` says what won't be paid (`not_paid_xof`), or, once paid out, what's to give back to the partner (`debt`, with its reference), never both. The appeal is sent once and moves nothing. The shop can write while its case isn't resolved, while its appeal waits, and while a debt isn't back.
- **Opened again.** A customer's appeal before the payout blocks the money again (FQ128): the shop's case reads `in_review` once more, with a step `reopened` that says Mon Bro looks at it again, and not why. An appeal refused, it reads its decision again.
- **A payment taken back** is a case the server opens, so the shop learns why the money left « Fonds confirmés ». It ends with who bears it, by an approved correction (`loss_to_shop`, `loss_not_to_shop`; part 3).
- **A sale's sums** are the shop's: its share at the partner, and the rest paid at the counter once handed over. What the customer paid in all, the difference included, isn't there.
- **A manager** has the cases about a sale or a restriction, **a finance role** those about a payout, an owner all. A manager finds a sale to ask about at the counter, once sales paid online are handed over there (Stage 6); until then, in a case that already names it. A blocked sale's `case_id` is absent for whoever can't open that case.
- `getBranchDashboard` counts the questions that wait (`case_questions`).

**Studio's disputes (S07)** are cases of S04's queue, read by `getStudioSupportCase`:
- **`StudioSupportCase` gains** `money` (the payment by our reference, each refund with its state, the shop's share and what holds it, the debt), `shop` (its side, with its question, photos and appeal), `proofs` and `next_news_at`. The partner's references stay on the payment's page, since support reads the case and not S09 (FQ71). For the same reason support reads that a proof is there and its note, never the file.
- **`appealed`** is an appeal that waits, the buyer's or the shop's, so a shop's shows in the same queue and count.
- **Writing to the shop** is open on every case with a shop's side, its own questions included.
- **Commands of their own.** The four operations Studio already uses keep their bodies and roles: adding a field there would have reached today's API, which would have dropped a proof silently, or sent a question for the shop to the buyer.
- **A decision about a shop's money** is previewed, then applied exactly as previewed, or refused as PREVIEW_STALE. The preview gives, for each end, what the buyer would be owed, what the shop would lose or owe, whether a payout is on its way, and what would still hold the money. No amount is typed (T43).
- **Giving back has two conditions** (spec §17; FQ128): the shop answered the last question asked or had its two days (`given_back_waits_for` says what's missing; STATE_CONFLICT otherwise), and, for a sale handed over, `product` says it was returned or never received.
- **While a payout with the sale is on its way,** giving back is recorded and waits (ADR-077). The case keeps its state, with `decision_waiting`, which Studio alone reads: the buyer and the shop learn the end once it applies, so nobody reads a refund that may wait for the shop's money (T34).
- **A buyer's appeal upheld** gives a second resolution in place of the first, which stays in the history. Refused, it's answered as before (`resolveStudioSupportCase`), the money is released from the case again, and the shop reads its decision a second time.
- **`can_ask_shop` and `can_decide`** say what's open now (the web lane's ask), so Studio never works FQ128's rules out: the shop is written to only while it can answer, and once giving back is recorded and waits, nothing else decides the case. A payment_problem about the shop is always decided, never resolved by hand, even once its money is paid out.
- **Two texts,** one for each side, and an internal reason.
- **`money_recovery`** is a case the server opens for what a shop owes, or for a payment taken back that nobody bears yet. The decision closes the buyer's case; this one ends by itself, once the partner confirms the money is back, at once when what the sale still held at the partner covered all of a payment taken back, or once a correction settles it (part 3): the shop doesn't bear it, or it's taken from its share. When the correction leaves the shop a debt, it stays open until that money is back. No one can close it before.
- **Kinds:** the queue's is `StudioCaseKind`. `StudioSupportCaseKind`, which Studio's account pages read exhaustively, is unchanged; `payment_problem` joins it once they have its words.

**A photo for a shop's case** is an upload like the others, with the purpose `case_evidence`. Until `api/st4-disputes`, the API refuses it to everyone alike (INVALID_REQUEST naming `purpose`) and writes nothing. **Studio's proof** has its own two operations: an operator has no merchant to name.

**Changed, all optional or additional:** `BranchDashboard.case_questions`, `SupportCase.next_news_at`, `StudioFinanceWork.money_cases`, a case (`id`, `reference`, `resolved`) on `StudioPayment` and `StudioRefund`, `UploadPurpose`, `StudioSupportEventKind`. In `StudioSupportCase`, `account` and `statement` become optional: a shop's case has no buyer, and one the server opened has no statement.

**For the web lane,** before `api/st4-disputes` reaches `dev`:
- Studio must read a case of a kind it doesn't know, one a shop opened and one without an account. Today `apps/studio/src/cases.ts` refuses the whole page for one such row, so the first case about a payment would hide every held pickup from support.
- `finance` joins the roles of the four case operations Studio uses, so its test of roles must accept both first. Without a filter it reads the cases about money alone: `payment_problem`, `money_recovery`, `shop_sale`, `shop_payout`.

The mock serves the new kinds of case (`fixtures/studio-cases.ts` `STUDIO_MONEY_CASES`) from `getStudioSupportCase` once Studio has their words.

## 3. Part 3, `api/st4-contract-settlements`

To come: Studio's payouts (S11), the partner's statements, differences and corrections (S12), and spec §33's measures (plan section 6).

## 4. Tests first

- `packages/contracts/src/contract.test.ts`: every endpoint's rules for each operation (254 with part 1, 274 with part 2); a case's new fields pinned for its buyer, and for Studio; which of support's operations finance has.
- `packages/contracts/src/payments.test.ts` (new): the operations and who may call them; no amount in any command; a buyer's payment and refund pinned field by field, with nothing of the partner's, the journal's or Studio's; the partner's references reach Studio's finance alone; `simulated` required on every record of money. The examples add up: what went back and what's owed are their refunds' sums and never pass what was taken; the balance at pickup; the difference; the shop's share; a refund's six sums. They agree with themselves: a sum in doubt is never `confirmed`, a confirmed payment has its time, one to be checked can be, a debit without a place is owed back whole, a refund is late 24 hours after it's owed and not before, waits only while due, and is offered again only once the partner said the first failed, for the same sum owed since the same moment. The commands refuse a phone number's field, another operator, an amount.
- `packages/contracts/src/shop-money.test.ts` (part 2): the operations and who may call them; no amount in any command; everything a shop reads pinned field by field, and none of its customer's words, references or ids in its examples; the four sums, the payouts' lines, the blocked sales and « Montant réglé » add up; a payout, an account, a question and a case agree with their own states and times; each case says the same on the shop's page and in Studio, and the same sum as the buyer's; a preview takes from the shop, once, what it gives back; the commands refuse a payment's id, half a decision, an amount. `examples.testing.ts` holds what both files share.
- `tests/src/uploads/uploads.test.ts`: a photo for a shop's case is refused, to everyone alike, and nothing is written.
- `tests/src/support/cases.test.ts`: a case about a payment is refused, a stranger first, and nothing is written.
- `packages/contracts/src/mock.test.ts`, `services/api/src/app.test.ts`: the mock answers each; each is planned, none registered.
- `apps/mobile/tests/api-shapes.test.ts` (the app lane's) passes on the new examples.
