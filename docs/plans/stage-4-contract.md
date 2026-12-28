# Stage 4, the contract: api slices 2a, 2b and 2c

Written on 25 December 2026 by the api thread, beside the api lane's plan (`docs/plans/stage-4-api.md` section 6). It declares the money's operations in `packages/contracts`, with their examples, so the app and web lanes build on the mock while the api lane builds the routes. Its sources: spec §11 to §17, §19, §27, §30, §32; ux §15, §19, §20; T1, T7, T9, T13, T32 to T44, T54, T56; ADR-009, ADR-076; FQ71, FQ124 to FQ129.

Nothing here serves a request: each new operation is in `services/api/src/routes.ts` `PLANNED`, with the slice that builds it, and answers as a path the API doesn't serve until then.

## 1. Part 1, `api/st4-contract-payments`

Thirteen operations:

| Operation | Method and path | Who | Built by |
|---|---|---|---|
| `listMyPayments` | `GET /v1/me/payments?state=…` | the buyer | `api/st4-payment-reads` |
| `getPaymentAttempt`, `checkPaymentAttempt` | `GET /v1/payment-attempts/{payment_id}`, `POST …/checks` | the buyer | `api/st4-payment-reads` |
| `receiveProviderEvent` | `POST /v1/provider-events/{provider}` | the partner's servers, by their signature | `api/st4-payments` |
| `listStudioPaymentsToCheck`, `searchStudioPayments` | `GET /v1/studio/payments-to-check`, `POST /v1/studio/payment-searches` | finance, administration | `api/st4-payment-reads` |
| `getStudioPayment`, `checkStudioPayment` | `GET /v1/studio/payments/{payment_id}`, `POST …/checks` | finance, administration | `api/st4-payment-reads` |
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
- **`Payment.problems`** says what a case may be opened for now, so no app works that rule out. While one is open it's empty, or holds the problems with the shop alone when that case is about something else (FQ130; `api/st4-disputes`).
- **What Studio lists** is what needs someone: `listStudioPaymentsToCheck`, bounded, with what's wrong, since when and who acts next (the web lane's ask; studio §9.1). Everything else is found by one whole reference. A shop has no reference: its page and its payouts lead there.
- **The order's own reference** (« Vente … ») is the one its shop reads, in part 2. It's never the payment's.
- **A debit we never asked for** is a payment with no account, no kind, no order and no amount asked, so those fields are optional in Studio's shapes.
- **The shop's share** of an order is in part 1, with every reason that holds it, before any payout exists (the web lane's ask).
- **À traiter's counts** are in `StudioOverview.finance`, beside `queues`: a new queue name would break Studio's exhaustive table. Part 3 adds payouts and differences there.
- **The partner's message** has no body in the contract: its fields are the partner's own. A bad signature answers UNAUTHENTICATED; a provider this environment doesn't have, NOT_FOUND.

**A case about a payment** (B30; spec §17). `SupportCaseCreate` takes the kind `payment_problem` with `payment` (`payment_id`, `problem`) and no subject. `SupportCase` and its summary carry `payment`: our reference, the problem, the product, the shop, what was decided and whether the refund waits. It stands beside `subject`, whose closed type the app reads exhaustively; `resolution.outcome` stays `closed`.
- Until `api/st4-disputes` serves it, the API answers INVALID_REQUEST naming `kind`, or `payment` with another kind, and writes nothing.
- The app refused a kind of case it didn't know, so the mock served no example of one until the app could read it (pull request 377). Now `getSupportCase`, `listMySupportCases` and `createSupportCase` each have one (`fixtures/payments.ts` `PAYMENT_CASES`).
- Studio's side of it (S07) is part 2's.

**Changed, all optional,** so no other lane's code breaks: `SupportCaseCreate.payment`, `SupportCase.payment`, `SupportCaseSummary.payment`, `StudioOverview.finance`; and one value more, `payment_problem`, in `SupportCaseKind`.

## 2. Part 2, `api/st4-contract-shops`

Twenty operations. The other half of what was part 2, Studio's payouts and statements, is part 3's (section 3): forty operations were too many for one review.

| Operation | Method and path | Who | Built by |
|---|---|---|---|
| `getBranchFinances`, `listBranchBlockedSales` | `GET /v1/branches/{branch_id}/finances`, `/blocked-sales` | owner, finance role | `api/st4-shop-finances` |
| `listBranchPayouts`, `getBranchPayout` | `GET /v1/branches/{branch_id}/payouts?state=…`, `…/{payout_id}` | owner, finance role | `api/st4-shop-finances` |
| `getPayoutAccount` | `GET /v1/merchants/{merchant_id}/payout-account` | owner, finance role | `api/st4-payout-account` |
| `requestPayoutAccountCode`, `changePayoutAccount` | `POST …/payout-account/codes`, `/changes` | owner | `api/st4-payout-account` |
| `listBranchCases`, `getBranchCase`, `createBranchCase`, `addBranchCaseMessage`, `appealBranchCase` | `/v1/branches/{branch_id}/support-cases…` | owner; manager (sales, restrictions); finance role (payouts) | `api/st4-disputes`; the appeal `api/st4-decisions` |
| `writeToStudioCaseShop`, `promiseStudioCaseNews`, `addStudioCaseProofs` | `POST /v1/studio/support-cases/{case_id}/shop-messages`, `/next-news`, `/proofs` | support, finance, administration | `api/st4-disputes`; the proofs `api/st4-recovery` |
| `previewStudioCaseDecision`, `decideStudioCase`, `answerStudioShopAppeal` | `POST …/{case_id}/decision-previews`, `/decision`, `/shop-appeal-answers` | administration | `api/st4-decisions` |
| `createStudioProofUpload`, `getStudioProofUpload` | `POST /v1/studio/proof-uploads`, `GET …/{upload_id}` | support, finance, administration | `api/st4-recovery` |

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
- **While a payout with the sale is on its way,** giving back is recorded and waits (ADR-077). The case keeps its state, with `decision_waiting`, which Studio alone reads: the buyer and the shop learn the end once it applies, so nobody reads a refund that may wait for the shop's money (T34). It waits too while a difference about that payout is open (S12), which two people may have to settle.
- **A buyer's appeal upheld** gives a second resolution in place of the first, which stays in the history. A resolution carries its own `decision`: the payment's last one, `money.decision`, may come from a later case. Refused, it's answered as before (`resolveStudioSupportCase`), the money is released from the case again, and the shop reads its decision a second time.
- **`can_ask_shop` and `can_decide`** say what's open now (the web lane's ask), so Studio never works FQ128's rules out: the shop is written to only while it can answer, and once giving back is recorded and waits, nothing else decides the case. A payment_problem about the shop is always decided, never resolved by hand, even once its money is paid out.
- **`money.holds_share`** says whether the case holds the sale's money while it's to decide (FQ145): false for a sale reported again after its decision, until its shop is asked or a decision to give the money back waits there. Studio's alone to read.
- **Two texts,** one for each side, and an internal reason.
- **`money_recovery`** is a case the server opens for what a shop owes, or for a payment taken back that nobody bears yet. The decision closes the buyer's case; this one ends by itself, once the partner confirms the money is back, at once when what the sale still held at the partner covered all of a payment taken back, or once a correction settles it (part 3): the shop doesn't bear it, or it's taken from its share. When the correction leaves the shop a debt, it stays open until that money is back. No one can close it before.
- **Kinds:** the queue's is `StudioCaseKind`. `StudioSupportCaseKind`, which Studio's account pages read exhaustively, is unchanged; `payment_problem` joins it once they have its words.

**A photo for a shop's case** is an upload like the others, with the purpose `case_evidence`. Until `api/st4-disputes`, the API refuses it to everyone alike (INVALID_REQUEST naming `purpose`) and writes nothing. **Studio's proof** has its own two operations: an operator has no merchant to name.

**Changed, all optional or additional:** `BranchDashboard.case_questions`, `SupportCase.next_news_at`, `StudioFinanceWork.money_cases`, a case (`id`, `reference`, `resolved`) on `StudioPayment` and `StudioRefund`, `UploadPurpose`, `StudioSupportEventKind`; and, with `api/st4-decisions`, `problem` on a case of Studio's queue. In `StudioSupportCase`, `account` and `statement` become optional: a shop's case has no buyer, and one the server opened has no statement.

**For the web lane,** before `api/st4-disputes` reaches `dev`:
- Studio must read a case of a kind it doesn't know, one a shop opened and one without an account. Today `apps/studio/src/cases.ts` refuses the whole page for one such row, so the first case about a payment would hide every held pickup from support.
- `finance` joins the roles of the four case operations Studio uses, so its test of roles must accept both first. Without a filter it reads the cases about money alone: `payment_problem`, `money_recovery`, `shop_sale`, `shop_payout`.

The mock serves the new kinds of case (`fixtures/studio-cases.ts` `STUDIO_MONEY_CASES`) from `getStudioSupportCase` once Studio has their words.

## 3. Part 3, `api/st4-contract-settlements`

Eighteen operations, all Studio's, for finance and administration alone:

| Operation | Method and path | Built by |
|---|---|---|
| `listStudioPayouts`, `getStudioPayout`, `reconcileStudioPayout` | `GET /v1/studio/payouts?state=…&branch_id=…`, `GET …/{payout_id}`, `POST …/reconcile` | `api/st4-settlements` |
| `listStudioHeldSales` | `GET /v1/studio/held-sales?state=…&branch_id=…` | `api/st4-settlements` |
| `previewStudioPayouts`, `sendStudioPayouts` | `POST /v1/studio/payout-sending-previews`, `POST /v1/studio/payout-sendings` | `api/st4-settlements` |
| `listStudioStatements`, `getStudioStatement` | `GET /v1/studio/statements`, `GET …/{statement_id}` | `api/st4-reconciliation` |
| `listStudioDifferences`, `getStudioDifference` | `GET /v1/studio/differences?state=…&statement_id=…`, `GET …/{difference_id}` | `api/st4-reconciliation` |
| `reconcileStudioDifference`, `followStudioDifference`, `addStudioDifferenceProofs` | `POST /v1/studio/differences/{difference_id}/reconcile`, `/follow-ups`, `/proofs` | `api/st4-reconciliation` |
| `giveBackStudioDifference` | `POST /v1/studio/differences/{difference_id}/returns` | `api/st4-give-back` |
| `proposeStudioDifferenceCorrection`, `proposeStudioCaseCorrection` | `POST /v1/studio/differences/{difference_id}/corrections`, `POST /v1/studio/support-cases/{case_id}/corrections` | `api/st4-corrections`, `api/st4-case-corrections` |
| `decideStudioCorrection` | `POST /v1/studio/corrections/{correction_id}/decision` | `api/st4-corrections` |
| `getStudioMoneyHealth` | `GET /v1/studio/money-health` | `api/st4-money-health` |

**Payouts (S11; FQ124)**
- **The server prepares, a person sends.** A payout `preparing` follows what's payable: a sale held since leaves it, so its page and its sum are what it would pay now.
- **Previewed, then sent exactly so,** one or a hundred together, all or none. The preview asks every reason again and says who's left out and why. Anything that moved between the two, a payout sent, a sum, a sale or an account, answers PREVIEW_STALE and sends nothing; the operator reads it again. This is stricter than the api lane's plan said (section 9: a sale blocked meanwhile would have left on its own), so nobody sends a sum they haven't read.
- **`sent` means settled:** the sales of a payout sent, or about to be, can't be held any more. So part 2's description of the state says « sent to the partner, or about to be ».
- **One the partner never had is sent once more by the server,** the same instruction with the same key (T41), if nothing holds its sales or its shop by then: `next_sending` says whether it does, and `kept_by` what keeps it. Once the partner's record has had nothing of it for two days without a break, and its statements neither, it ends as `refused`, never for the account, and `no_trace` says why, there and in the lists (`docs/plans/stage-4-never-had.md`). One `to_verify` says why (`trouble`), and one `refused` too (`refusal`): when it's the account, the merchant's payouts wait until the owner gives one again, the same or another, so the same sale isn't refused every day. One the partner contradicts after it ended reads `to_verify` again.
- **`refused_before`,** while it's `preparing`, says how many payouts that held one of its sales the partner has refused for a reason it alone knows, and on its page `last_refused` names the last of them: money refused twice is worth a question to the partner (`docs/plans/stage-4-payout-ceilings.md`).
- **The account** is its network, two digits, whose it is and when the partner checked it, on the list and the preview too. The number is nowhere (T13).
- **What isn't payable yet** is a list of its own, `listStudioHeldSales`: every reason of each sale, and the page where it's followed. What holds a whole branch, an account not checked or its 72 hours (FQ129), a restriction, counts once the sale's own time has come, as the shop reads it. Nothing there releases one (T43).
- **The branch's money** stands beside a payout, and beside one branch's held sales, in the four sums its shop reads. A payment taken back is in none: that money has left the partner.

**Statements (S12; spec §16)**
- **One a day,** fetched by the server. `missing_days` names those that should be here and aren't, until they come. Nobody uploads one.
- **Two sides next to each other,** each opening, in, out, corrections and closing, with the gap each day opened and closed with. They stay what they were (T40): a correction counts on the day it's approved, and so does a movement we learn of once its day was compared. So the 7th keeps its gap and the 8th closes it. The statement's state says whether its differences are settled.
- **`agrees`** means that nothing on either side lacks its equal, whatever gap earlier days left.
- **`to_cover_xof`** adds up the partner's fees and the losses approved, less what Mon Bro has put back (`stage-4-own-money.md`). No buyer and no shop pays them: they're Mon Bro's to put back at the partner, and a sale whose own payment was lost waits until it has. Whether the partner lets an account run short meanwhile is for its contract (FQ21), before any real money (T44).

**Differences (F13)**
- **A difference is a record of its own,** with who follows it, when to look again, proofs and history, so no case is opened beside it. It names in `blocks` the sale it holds, and no other.
- **One about a payout holds none,** since its sales are settled; except a payout the partner refused and then seems to have paid: each of its sales waits, so none is paid twice.
- **Ours is what we recorded on the partner's word, or only what we asked for** (`recorded`). Money taken by mistake is recorded as it came (section 4 of the plan), so its difference shows no gap between the two accounts. An instruction refused or failed is nothing on our side.
- **It may come before any statement:** another sum than asked, or a debit nobody asked for, opens one as soon as the partner says so. The day's statement, when it comes, joins that one: one movement has one difference not settled at a time.

**How a difference ends.** Only the partner's evidence says that money moved or didn't (T34); a person never does. What each may offer:

| The difference | The partner's own evidence | What a person may do |
|---|---|---|
| A debit nobody asked for | Recorded as it came | Give it back |
| A payment for another sum than asked | Recorded as it came | Give it back; or, for more than asked and only while its order still waits for that payment, `match_payment`: the order is named, and the rest goes back |
| A payment we recorded: the partner took more | ¹ The rest is recorded as it came | ¹ Give the rest back |
| … it took it twice | The second is a payment of its own, given back by the rule (T35, F12): nothing waits for a person | |
| … it has less, or doesn't have it | Its answer applies: taken back whole, whose case opens; ¹ or in part | `keep_ours` |
| A payment taken back that we didn't know of; ¹ for more than it took, or a second time | It applies, and its case opens | |
| … that we recorded, and it doesn't have, or has for less | ¹ Its answer applies: that money is the order's again, or its buyer's if the order is over, and what the case or its correction did is undone by a new entry | `keep_ours` |
| A refund or a payout without news, that its statement has | Its evidence applies: `confirmed` or `paid`, and no difference opens | |
| … that it confirms for another sum than asked (`mismatch`): less | It sends the rest, or says it did | `keep_ours` |
| … more | | `keep_ours`, and once a statement has it `partner_fee` or `loss`: any of them confirms it at our sum |
| A refund it had refused, that it made | It becomes `confirmed` while none took its place; ¹ else the one that was to is cancelled. If that one already left, it's `twice` | `keep_ours`; ¹ then `loss` for the second |
| A payout it had refused, that it made | ¹ It applies sale by sale: not paid since, this payout settles it; paid again since, it's `twice` for that share alone; its money gone back to its buyer since, the shop owes it, with its case (FQ128). Until then, each sale not paid again waits | `keep_ours`; ¹ then `loss` for the shares paid twice |
| A refund or a payout we recorded, that it doesn't have | ¹ Its answer applies: a refund that failed is made again from S10 (« Relancer »), a payout refused gives its sales back to a later one, and a debt about them ends | `keep_ours` |
| … it has less | It sends the rest, or says it did | `keep_ours` |
| … it has more | | `partner_fee`, `loss`, `keep_ours` |
| … it sent it twice | | `loss`, `keep_ours` |
| Its own fee, or money out that nothing of ours explains | | `partner_fee`, `loss`, `keep_ours`, the first two once a statement has it |
| Money out with no line at all: a day that began with less than the one before had ended with (`off_statement`, `stage-4-off-statement.md`) | | `keep_ours`; and `partner_fee`, `loss` once our books miss all of it and it can't be a refund's or a payout's that waits for its answer |
| … money in | | `keep_ours` |
| What a shop gave back: only the partner has it, ¹ or for more | Recorded as it came, when it's no more than the debt; ¹ else up to it | |
| … it has less, or doesn't have it | When a message says it, the debt and its case are open again for the whole of it; ¹ when only the statement does, or for a part | `keep_ours` |

¹ Not built: it waits for the partner's contract, which says whether it can contradict what its own record confirmed or refused, and how (`stage-4-corrections.md` section 6). Until then the difference stays open, or the record « À vérifier », and what it's about is held.

- **Giving back** (`give_back_xof`) is a refund by section 8's rule of the plan, of what no order holds in that very debit and never more than it took (T39), so one person starts it, once they've looked into it.
- **Nothing but `match_payment` and giving back is offered before the statement of the difference's day has been compared:** until then the partner may still say otherwise.
- **`keep_ours` always needs the partner's written answer, attached.** Of money received that matched nothing, it's offered only when the statement of its day lacks it, and settles that it's there: whose it is stays to settle, since that money is somebody's. When the partner then puts its books right under the same reference, nothing opens; when a later statement still says otherwise, its day reads as settled. A line under another reference is a difference of its own.
- **Afterwards,** a refund or a payout is `confirmed` or `paid`, with our sum after `keep_ours` and `partner_fee`. After `loss`, all that reached the buyer counts as given back to them; a payout keeps its sales, and the shop owes nothing for the partner's mistake.
- **A dispute won after a loss** takes the shop's whole share, as the journal's rules do: what the loss already gave the buyer pays the loss back first, and the buyer is owed the rest (T39). So the shop may lose more than the refund.
- **Before anything is corrected,** the partner's word on another refund or payout of the same sale, on its way, or, on a case, on its payment itself: `options_wait_for` names it (ADR-077).
- **What stays open on purpose,** since only the partner can end it: money in that's no payment, what a shop gave back beyond its debt, a refund or a payout it won't complete, and a payout or a refund it sent to another account than ours (`to_verify`). The partner's contract may bring what's missing here (FQ21).

**A payment taken back (spec §17)**
- **Its `money_recovery` case** offers `shop_bears` and `loss`, alone, by two people too. The shop never bears more than it had: what's left (`left_xof`) keeps the case open for another correction.
- **The shop reads the words written to it,** once approved. Support reads neither the options nor the corrections, whose reasons may quote the partner: the resolution it reads names the correction by its reference.
- **A shop's debt never paid back stays open,** on purpose: FQ128 says who doesn't pay it, and what may be taken from a shop is for its terms (FQ21, FQ22).

**Two people for a correction (FQ127).** `options` holds those possible now, each with its `effect`; no command takes a sum or an account (T43). Approving is for someone else than the author; refusing is open to both, so the founder alone can take back a mistake while a correction waits for a second person. What would change its effect makes it `outdated`, and another is proposed. The author is `by`, as every other operator's field in Studio, which takes operators down to a name (its `operators.test.ts`). It frees nothing by itself: a sale it stops holding joins a later payout (T43). What each kind posts in the journal is slice 9's, with new rules in `packages/domain` where section 4 of the plan has none, alone in their PR.

**The measures (spec §33)** are counts and times, no sum: each sits on the page where someone acts on it, so there's no page of its own (the web lane's plan, section 3). The delay at a close joins in Stage 6, the notifications that wait in Stage 5.

**Links between pages** are `{ id, reference }`, and `resolved` where the other record may be over, so a page can name what it leads to.

**Changed in parts 1 and 2:** `StudioFinanceWork.payouts_to_send`, `payouts_to_check` and `differences_to_examine`, optional until their slices; `StudioPayment.recovery_case` and `difference`, and `StudioRefund.difference`, optional; `StudioCaseMoney.correction_options`, `options_wait_for` and `corrections`, on a payment taken back alone; `StudioSupportCaseSummary.correction_waits`, optional; `StudioCaseShop.simulated`, required (T44; the web lane's ask). `StudioSupportResolution.decision`, what that case itself decided, since the payment's last decision may come from a later one (the web lane's ask). `BranchBlockedSale.case_id` is there until the shop's case is resolved or while its appeal waits. In the examples, Ben's account has one reference everywhere, `B3KD-5RWU`: Studio's payments had another.

## 4. Tests first

- `packages/contracts/src/contract.test.ts`: every endpoint's rules for each operation (254 with part 1, 274 with part 2, 292 with part 3); a case's new fields pinned for its buyer, and for Studio; which of support's operations finance has.
- `packages/contracts/src/payments.test.ts` (new): the operations and who may call them; no amount in any command; a buyer's payment and refund pinned field by field, with nothing of the partner's, the journal's or Studio's; the partner's references reach Studio's finance alone; `simulated` required on every record of money. The examples add up: what went back and what's owed are their refunds' sums and never pass what was taken; the balance at pickup; the difference; the shop's share; a refund's six sums. They agree with themselves: a sum in doubt is never `confirmed`, a confirmed payment has its time, one to be checked can be, a debit without a place is owed back whole, a refund is late 24 hours after it's owed and not before, waits only while due, and is offered again only once the partner said the first failed, for the same sum owed since the same moment. The commands refuse a phone number's field, another operator, an amount.
- `packages/contracts/src/shop-money.test.ts` (part 2): the operations and who may call them; no amount in any command; everything a shop reads pinned field by field, and none of its customer's words, references or ids in its examples; the four sums, the payouts' lines, the blocked sales and « Montant réglé » add up; a payout, an account, a question and a case agree with their own states and times; each case says the same on the shop's page and in Studio, and the same sum as the buyer's; a preview takes from the shop, once, what it gives back; the commands refuse a payment's id, half a decision, an amount. `examples.testing.ts` holds what both files share.
- `packages/contracts/src/studio-settlements.test.ts` (part 3): the operations and who may call them; no amount, account or sale in any command; nothing raw, no number and no buyer in any answer. The examples add up: a payout's sales, the four sums, a preview's total, each statement's two sides and its gaps, one day opening as the day before closed, each difference's, every franc of each correction's effect by its kind, the measures against the lists. They agree with themselves: `paid` only on the partner's word, a sale in one payout, a hold with its page, what holds a whole branch only once a sale's time has come, money given back only where it came in and no order holds it, the corrections the table above gives each case and no other, what still holds a sale they free, two people in an approved correction, one reference for one record on every page. A payout reads the same in Studio and at its shop; the held and waiting sales are the shop's own sums, a payment taken back apart.
- **For slice 9, on the server:** support reads no correction and no option of a case; a movement with a difference not settled gets no second one from its statement; a money return or a correction sent twice at once makes one; a refund on its way empties the options; a payout refused and found paid takes its sales out of the one being prepared; a refund made again and its first one found made are never both sent; every row of the table above, each with its sums.
- `tests/src/uploads/uploads.test.ts`: a photo for a shop's case is refused, to everyone alike, and nothing is written.
- `tests/src/support/cases.test.ts`: a case about a payment is refused, a stranger first, and nothing is written.
- `packages/contracts/src/mock.test.ts`, `services/api/src/app.test.ts`: the mock answers each; each is planned, none registered.
- `apps/mobile/tests/api-shapes.test.ts` (the app lane's) passes on the new examples.
