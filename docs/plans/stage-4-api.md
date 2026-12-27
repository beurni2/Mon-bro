# Stage 4, api lane: money infrastructure, with the simulated partner

Written on 25 December 2026 by the api thread, once the founder wrote "in the meantime you can start stage 4" (03:46 UTC). The scope is `docs/MILESTONES.md`, Stage 4, "api". Its sources: spec §11 to §13, §15 to §17, §19, §25 to §27, §30 to §33, §38 to §40; ux §13 to §15, §17 to §20 (B28, B30, M18, M19, S07, S09 to S12, UX10); T1, T6 to T9, T13, T14, T22 to T25, T32 to T45, T54 to T60; ADR-009, ADR-057, ADR-076 and ADR-077 (new); FQ21 to FQ23, FQ25, FQ71, FQ72, FQ124 to FQ129 (new). The index, `docs/plans/stage-4.md`, holds what crosses lanes.

**Plan only.** Nothing here is built before this plan merges, and nothing is built on ADR-076 or ADR-077 before the founder answers them.

**The exit it works toward:** "Validate partner evidence for full/partial returns, uncertain debit, reversals and conditional settlement." Here the evidence is the simulated partner's, labelled as such everywhere (T44).

## 1. Where it starts

- **What `main` has of money:** the arithmetic of a campaign and the refund's cap, as pure functions with property tests (`packages/domain/src/money/campaign.ts`, `refunds.ts`: `refundable`, `overRecovered`, `reserveRefund`); whole francs on every amount; the switch `paid_joins`, which only `dev` can turn on (`services/api/src/studio-switches.ts`); Studio's role `finance` and a branch's capability `view_settlements`, which open almost nothing yet; support cases with their hold on a reservation (0032); savings (0055).
- **What it builds on:** commands with their receipts (`command.ts`), the outbox and the leased jobs (`jobs.ts`, 0007), the server's clock and the dev clock, the authorization module, the privacy matrix and the leak scanner.
- **What it doesn't have:** a paid campaign. Plans d'offre, their places, their checkout and their close come in Stage 6. Section 3 says how money is built and shown before them.

## 2. The rules, and where each is kept

- **Only the partner's evidence moves money forward** (T34, T56). One function applies evidence, whether it came by a callback, a lookup or a statement, and nothing else writes `confirmed` anywhere. It checks the provider, the environment, the amount, the currency, the merchant and the reference, and applies only a legal step; anything else opens an investigation, and both observations are kept.
- **One debit, one record** (spec §27). A payment attempt has one reference of ours, drawn before the partner is called, and at most one transaction of the partner's, unique within its account and environment. A late or a second debit is its own record, owed back in full, and so is one the partner shows and we never asked for.
- **A refund is an obligation first** (T41). It's written in the transaction that decides it, against one debit, its amount reserved on what that debit has left, then sent by the worker with an operation key that never changes. No answer means asking about that instruction, never sending another.
- **The journal explains every franc** (T40). Double entry, balanced at commit by the database, append-only, each entry from one source event and one only. A correction is a new entry.
- **A payout waits for its reasons to be gone** (T42). A sum is payable when the purchase was handed over, FQ125's time has passed, and nothing blocks it: a dispute, a difference with the partner's statement, a payout account not verified, a restricted shop, a refund not settled, a payment the partner took back. It's reserved in one batch at a time, and the database refuses a second. From the moment its batch is sent, a sum can't be held any more; it's posted and shown as paid only on the partner's confirmation (T34).
- **No lone manual release** (T43; FQ23). No route pays out or gives back an amount typed by hand. Studio replays, asks the partner again, holds, or proposes a correction that a second person approves (FQ127).
- **Simulated money says so** (T44). Every payment, refund, payout, statement and case answers `simulated: true`, from the record's environment, and the screens take their label from it alone. `prod` has no simulated partner to call and refuses to start beside its tables.
- **Who reads what** (T6, T9). A buyer: their own payments, our references, never the partner's nor the journal. A shop's owner and finance: their branch's sums and payouts, never another branch's they aren't named at, a payer, another shop or a buyer's words in a dispute. Support: a payment's state, on a case. Finance and administration: the partner's references, the journal and the statements, each read audited. The partner's raw evidence: the worker, and finance through a redacted view.

## 3. Money before Les bons plans (ADR-076)

Every payment needs something it pays for, and Stage 6 brings that thing. So:

- **A paid order (`app.paid_order`) is what a buyer pays for online:** the buyer, the branch and its merchant, the product, branch and terms as accepted (T59), the payment model, the highest price, the amount due now, the fees, and where it came from. Its life is its own: open, then successful at one final price set once, failed, or cancelled; then handed over. Payments, refunds, proceeds and journal lines hang from it. In Stage 6 a participation makes one, and none of the money tables change.
- **In this stage an order has one source: `simulation`.** Only an `ops` script on `dev` makes one, for a test account and a shop the founder picks, naming a published product. It moves no stock and makes no pickup code (T22, T25): a purchase in Les bons plans does both, in Stage 6.
- **The same script plays the parts Stage 6 will play:** start a payment with the outcome asked, give the final price, hand over, cancel, say the shop can't supply. It calls the service functions Stage 6 will call, and never writes a payment, a refund or an entry itself. It never calls the partner either: it leaves the job, and `dev`'s worker makes the call and sends the partner's callbacks. The run's page is public, so the account is named by its position among `dev`'s test numbers, as the script `staff` does.

**The simulated partner** (ADR-009) is a partner, not a shortcut in our tables:
- It keeps its own records, in tables of its own made only in tests and on `dev`, there by the script's first run (`db/dev/simulated_partner.sql`, as the dev clock is: not a migration). Its statement is made from them, so reconciling compares two sets of books.
- It answers through the adapter as a partner would, late or not at all, and sends its signed callbacks over HTTP to the real route, `POST /v1/provider-events/{provider}`.
- **Its outcomes, chosen per transaction:** success; refusal; silence, then success or refusal; success after the place has gone; a duplicate and an out-of-order callback; a wrong amount; a reversal; a refund that times out, then went through or didn't; a statement with a wrong amount, a missing line or an unexplained debit; a payout refused, or without an answer; a shop's debt paid back.
- Its authorization page, labelled « Simulation — aucun argent réel » (ADR-009), comes with Stage 6's checkout, which opens it. Until then the script says what the buyer chose.
- Its signing key is made on `dev` as the others are: the script `keys` makes the keys `dev` lacks and prints none, so the founder adds nothing.

**The adapter's test suite is written against the interface,** so the contracted partner's adapter passes the same cases before any real money (T44; FQ21).

## 4. The journal (T40; spec §16)

The accounts are the partner's money, seen from the buyers' and the shops' side. Whole F CFA. Each line names its order and its debit; a line of the statement that has neither (the partner's monthly fee, money out that nothing explains) names that line, since it has no purchase to name (ADR-076).

| Event | Debit | Credit |
|---|---|---|
| The partner confirms a payment as expected | Partner clearing | Customer funds pending; buyer fees, when there are any |
| The partner took money we can't match: a wrong amount, a debit we never asked for | Partner clearing, by what was really taken | Unexplained funds |
| That money is matched to its order, or owed back | Unexplained funds | Customer funds pending, or buyer refund payable |
| A debit with no order to serve: a late one, a second one | Customer funds pending | Buyer refund payable |
| The order succeeds at its final price | Customer funds pending | Buyer refund payable: what was paid less the final price, never below zero; conditional merchant payable: the rest |
| The order fails or is cancelled | Customer funds pending | Buyer refund payable |
| The shop can't supply, or a dispute is upheld, before a payout is sent or once it's refused for good | The account that holds the shop's share: conditional merchant payable, or merchant eligible | Buyer refund payable |
| Handed over, FQ125's time passed, nothing blocking | Conditional merchant payable | Merchant eligible |
| The partner confirms a refund | Buyer refund payable | Partner clearing |
| The partner confirms a payout | Merchant eligible | Partner clearing; merchant fees, when there are any |
| A dispute upheld once the payout is confirmed | Merchant receivable | Buyer refund payable |
| The shop's debt comes back to the partner | Partner clearing | Merchant receivable |
| The partner takes a payment back | Reversals to allocate | Partner clearing |
| That reversal is taken from what the order still holds (section 8) | Customer funds pending, buyer refund payable, then the account that holds the shop's share | Reversals to allocate |
| An approved correction says who bears the rest | The account that holds the shop's share, then merchant receivable; or losses allocated | Reversals to allocate |
| The partner's own fee | Partner fees | Partner clearing |
| Money out that nothing explains | Unexplained funds | Partner clearing |
| A correction, approved | As proposed | As proposed |

Whenever money becomes the buyer's again, what they already took back from the partner comes off first: that part is credited to the reversals to allocate, or to the losses it was written off to, and only the rest to the buyer refund payable (`docs/plans/stage-4-posting-rules.md` section 3).

**Two orders, by hand,** at a final price of 10 000:

| | Paid | Going back | The shop's share at the partner | At the counter |
|---|---|---|---|---|
| Full prepayment of 15 000 | 15 000 | 5 000 | 10 000 | 0 |
| Deposit of 3 000 | 3 000 | 0 | 3 000 | 7 000, in the receipt and out of the journal |

If the shop then can't supply, 10 000 more goes back on the first (15 000 in all), and 3 000 on the second.

- The rules are one pure function in `packages/domain` (event and amounts in, balanced lines out), tested with generated histories: every entry balances; our refunds of one debit never pass what it captured; replaying an event adds nothing; and once everything is settled, only the fees' and the losses' accounts hold a balance. Until then, what a shop owes, the refund that waits for it and a reversal to allocate are open items, each with its case.
- The database refuses an entry that doesn't balance at commit, a second entry for one source event, and any change or deletion.
- **Partner clearing equals the statement's closing balance,** or the difference is a named item (section 9).
- All fees are zero in the simulation, and their accounts exist: the contract with the partner fills them (spec §40).

## 5. The slices, in order

One branch and one pull request each, from `main`, through `CLAUDE.md`'s loop. Each has the privacy review and the money-and-concurrency review (`docs/GITHUB.md`, step 4). A change to `packages/domain`'s money goes alone, with its property tests. Each slice writes its own short plan first.

| # | Branch | What | Migration | Done when |
|---|---|---|---|---|
| 1 | `api/st4-plan` | This plan, the index, ADR-076, ADR-077, FQ124 to FQ129 | | The founder's approval |
| 2a | `api/st4-contract-payments` | The contract, part 1 (section 6) | | The mock answers it; the app and web lanes told |
| 2b | `api/st4-contract-shops` | The contract, part 2 (section 6): the shop's money and cases, Studio's disputes | | The same |
| 2c | `api/st4-contract-settlements` | The contract, part 3 (section 6): Studio's payouts, statements and measures | | The same |
| 3 | `api/st4-partner` | The adapter's interface, the simulated partner, the adapter's suite | (dev's own tables) | Every outcome of section 3 plays in a test |
| 4a | `api/st4-posting-rules` | The posting rules, and a refund's state `cancelled`, which frees its amount, in `packages/domain` | | The generated histories pass |
| 4b | `api/st4-journal` | Paid orders, the partner's debits and the journal | 0058 | The spec's worked example, franc for franc |
| 5a | `api/st4-payments` | Payment attempts, the callback's route and inbox, the follow-up, a payment taken back (section 7) | 0059 | F03, F04 (their money halves), in the tests |
| 5b | `api/st4-payment-reads` | Mes paiements, « Vérifier le statut », Studio's lookup and its payments to check (section 7) | 0060 | B28 and S09 answer in the tests, each to its own readers |
| 5c | `api/st4-money-script` | The simulated partner on `dev`: its tables, its key, its messages; the script `money` | | The script rehearsed in the session |
| 5d | `api/st4-ops-ci` | The `ops` workflow offers the script `money` (a CI-configuration pull request, under a freeze) | | The first simulated payment on `dev`, with the founder's yes: B28 and S09 there |
| 6 | `api/st4-refunds` | Refunds, their follow-up and reconciliation (section 8) | 0061 | F12, F16, UX10; S10 on `dev` |
| 7a | `api/st4-disputes` | Cases about a payment, the money a dispute holds, the shop's side and its own cases (section 8; `stage-4-disputes.md`) | 0062 | F14's first half; B30, M19 and S07's reading on `dev` |
| 7b | `api/st4-decisions` | A decision about a shop's money, previewed then made; both appeals (section 8) | 0063 | S07's decisions on `dev` |
| 7c | `api/st4-recovery` | A payment taken back before the payout, and Studio's proofs (section 8) | 0064 | The rest of S07 on `dev` |
| 8a | `api/st4-payout-account` | The payout account, its verification and its change (FQ129) | 0065 | M18's account on `dev` |
| 8b | `api/st4-settlements` | What's payable, with FQ125's 48 hours written in each order's terms, batches, payouts, S11 (section 9; `stage-4-settlements.md`) | 0066 | F14; S11 on `dev` |
| 8c | `api/st4-shop-finances` | M18: the branch's money, its blocked sales, its payouts, and the shop's question about one | 0067 | M18 on `dev` |
| 8d | `api/st4-paid-decisions` | A decision for the buyer once the shop is paid, what it then owes, and the refund that waits for it (section 8; `stage-4-paid-decisions.md`) | 0068 | The rest of F14 on `dev`, but for 8e's |
| 8e | `api/st4-waiting-decisions` | A decision taken while the payout is on its way, applied on the partner's word (section 8; the same plan, section 8) | 0069 | The rest of F14 on `dev` |
| 9a | `api/st4-reconciliation` | Statements and differences (section 9; `docs/plans/stage-4-reconciliation.md`) | 0070 | F13; S12 on `dev` |
| 9b | `api/st4-give-back` | Giving back a debit nobody asked for, or of another sum than asked, and ending the payment that later named it (`stage-4-payments.md`, section 3) | 0071 | F13, T39; S12 on `dev` |
| 9c | `api/st4-corrections` | A difference settled by two people: our side kept, a payment matched, a fee, a loss (`stage-4-corrections.md`, sections 3 and 4) | 0072 | F13, T43; S12 on `dev` |
| 9d | `api/st4-case-corrections` | Who bears a payment the partner took back, its shop or Mon Bro, settled on its case by two people (`stage-4-corrections.md`, section 5) | 0073 | F10, F14, T43; S07 on `dev` |
| 9e | `api/st4-late-evidence` | A statement settles what a message had said before it of money a shop gives back; a decision waits for a payout's difference; what the partner's contract has to say first (`stage-4-corrections.md`, section 6) | 0074 | F13, F14 |
| 10 | `api/st4-money-health` | The incident dashboard's measures (`getStudioMoneyHealth`). No migration. The daily jobs and the races came with the slices that needed them (`money/payout-races`, and the random weeks of `money/statement-random` and `money/debt-random`); the load rehearsal is Stage 8's (`docs/MILESTONES.md`) | | Spec §33's measures in Studio |
| 11 | `api/st4-gate-b` | Gate B's money checks, played from end to end, then its report, both stages, with the other lanes' parts (`stage-4-gate-b.md`) | | The founder's answer |

3 and 4a need no contract and start while the app and web lanes read 2a and 2b. 2c was 2b's second half: some forty operations were too many for one review, and only the web lane's last two pages wait for it. 7 is three pull requests, since one would be too much for a review. 7c and 8a can change places.

## 6. The contract (2a, 2b, 2c)

Names are settled in the slices. Every answer carries `server_time`; every sum is a whole number of francs with its currency; every record of money carries `simulated`.

**Part 1: payments and refunds**
- **The buyer (B28):** `listMyPayments` (a filter of several states), `getPaymentAttempt`, `checkPaymentAttempt`: « Vérifier le statut » asks the partner about the same payment, at most every 15 seconds, and never starts one (T41). A payment has its reference, type (deposit or full), amount, fees, network, dates and state; its product, branch and area; what's left to pay at pickup; its refunds inside it, with what's still owed; its open case; its purchase, null until Stage 6.
- **Closed states.** Payment: `pending`, `to_verify`, `confirmed`, `failed`, `reversed`. Refund: `due`, `in_progress`, `confirmed`, `to_verify`, `cancelled` (the partner took the payment back first). « Remboursé » and « Remboursement confirmé » go with `confirmed` alone (T34).
- `createSupportCase` takes a payment.
- **The partner:** `receiveProviderEvent` (`POST /v1/provider-events/{provider}`), signed, no session; NOT_FOUND for a provider this environment doesn't have.
- **Studio (S09, S10):** `searchStudioPayments` by our reference, the partner's or the buyer's account reference, each exact, never a list to browse; `getStudioPayment`, with the debit, the order, the amount and the shop's share apart, and why that share is held; `checkStudioPayment`; `listStudioRefunds`; `getStudioRefund` with its history, its evidence, who follows it and the next check's date; `reconcileStudioRefund` (a reason; asks about the existing instruction); `followStudioRefund` (who, and when next); `relaunchStudioRefund`, only when the answer says `can_resend`: the partner has said the first gave nothing back.
- **Evidence,** for a case, a refund or a difference, is a private upload of its own purpose, read through short-lived links after the check (T14).

**Part 2: shops and disputes**
- **The shop (M18):** `getBranchFinances`. « Fonds confirmés auprès du prestataire » is the shop's share still at the partner, and splits into four sums that add up to it: `ready` (a payout still `preparing` included), `on_its_way` (a payout `sent` or `to_verify`), `waiting` and `blocked`; « Montant réglé » is what was paid out. What's owed to buyers, and an order without its final price yet, are lines apart. `listBranchPayouts` (a filter of states) and `getBranchPayout`: `preparing`, `sent`, `paid`, `to_verify`, `refused`. A blocked sum's reasons: `dispute`, `partner_difference`, `account_not_verified`, `shop_restricted`, `refund_open`. A payment the partner took back leaves « Fonds confirmés », since the partner no longer holds it: the shop reads it as a case, with its amount.
- **The payout account:** `getPayoutAccount` (network, last two digits, whose it is, `verified`, `checking` or `refused`), `requestPayoutAccountCode` and `changePayoutAccount` (the owner, with a fresh SMS code; the owner's or the shop's account, in the name Mon Bro verified, never one that's typed).
- **The shop's cases (M19):** list, open (a sale, a payout or a restriction), read, add a message or a photo, answer a dispute's question, appeal. `getBranchDashboard` counts the cases that wait for the shop's answer, for whoever may answer: a push comes with Stage 5 only.
- **Studio's disputes (S07),** on the cases of S04: the money at stake and its hold, a question to the shop with its deadline, the two outcomes (FQ128), the shop's cases, and both sides' appeals. A decision for the buyer after the payout reads `awaiting_recovery` on the case, for both sides, and never as a refund on its way (T34).

**Part 3: Studio's payouts and statements**
- **Studio's payouts (S11):** the batches, one batch with its lines, fees, holds and account checks, and its sending.
- **Studio's reconciliation (S12):** the statements; the differences, each with its evidence, who follows it and the next check's date; a correction proposed, with the server's preview of its amount and of the payout it would free, then approved.
- **Studio's queues:** blocked payouts and differences join `getStudioOverview`, beside the late refunds and finance's cases of parts 1 and 2; `getStudioMoneyHealth` gives spec §33's measures, the partner's messages not handled yet and the last statement received.

## 7. Payments (slice 5)

- **Starting one** is a service function: lock the order; refuse when it's no longer open or already has a confirmed debit; find an unresolved attempt and reuse it whatever the device (T33; F01's half); else write the attempt, its reference and its dispatch job together. The partner is called after the commit, with no transaction open (T24; spec §25). The buyer's « Payer » is Stage 6's; here the script starts the payment and the worker makes the call.
- **The callback:** check the signature on the raw body, store it once by the partner's event id, answer once it's stored, and queue the job. The same event again answers the same and changes nothing. A bad signature stores nothing and leaves a line in the log.
- **The follow-up:** a job per unresolved attempt asks the partner with growing gaps, and keeps asking after the attempt's hold has ended, since an ended hold proves nothing (T35). After ten minutes without an answer (FQ25's verification window), the payment reads `to_verify`: « Ton paiement est en cours de vérification. Ne paie pas une deuxième fois. »
- **Out of order** (F04): a late « pending » never undoes « confirmed »; two results that disagree ask the partner's own record, and both are kept.
- **A debit that serves nothing** is confirmed as taken, never as a place, and owed back at once (T35; F05's half): this slice posts what's owed, and slice 6 makes the refunds, those already owed included.
- **A wrong amount** is posted as what was really taken, to the unexplained funds, never as the order's payment, and opens an investigation (F13).
- **A payment taken back** by the partner after its confirmation reads `reversed` for the buyer and is posted at once. What the order still holds is blocked, and section 8 says where the loss goes.
- **A buyer's payer number is never asked for, read or shown:** it's entered on the partner's page. The partner's raw messages, kept as evidence and read by no route, may hold it: how long they're kept is decided before a real partner (FQ22).

## 8. Refunds and disputes (slices 6 and 7)

- **Where a refund comes from, and nowhere else:** the difference at the final price; a failed, cancelled or unsupplied order; a debit that serves nothing or that we never asked for; a wrong amount, once looked into; a dispute upheld. Each writes the obligation under the order's lock, or the debit's own when it has no order, against that one debit, through `reserveRefund`: the refunds of a debit never pass what it captured, and a duplicate debit's return is never counted against the first (T39; spec §17; F12).
- **Sending:** the worker sends each with its operation key. A timeout asks about that key; the operator's « Vérifier auprès du prestataire », pressed twice, asks twice and sends nothing (F16). If the partner never received the instruction, the worker sends the same one once more, with the same key (T41; `docs/plans/stage-4-never-had.md`). Only the partner's word that it failed for good, or never arrived, with no money moved, lets « Relancer le remboursement » close it and make a new one for the same sum, with a reason: until then its amount stays reserved, so nothing else takes it.
- **Late** (FQ126): 24 hours without the partner's confirmation puts it in S10, and the buyer reads « Remboursement à vérifier ». No date is promised until the partner's contract gives one. A refund that waits for a shop's money isn't late: it has its own state, `awaiting_recovery`.
- **A saving's correction after a refund (A13's second half) moves to Stage 6.** `docs/plans/stage-3.md` put it here. But a saving belongs to a purchase that was reserved and collected, paid at the counter (0029, 0055), and no such purchase can be given back through the partner; the spec's case is a prepaid one, which Stage 6 makes.
- **A dispute** is a support case about a paid order, for a closed list of reasons: not supplied, more asked, defective or different. A refund that's missing is a case too, but holds nothing of the shop's and has neither of a dispute's ends: it closes on the partner's confirmation or its written answer (spec §17). A dispute holds the shop's share from the moment it opens, under the case's lock then the order's, so a payout being sent at the same moment either has the sum or doesn't (F14); but a sale reported again after its decision holds nothing until its shop is asked (FQ145; `stage-4-reported-again.md`). The other orders go on.
- **What each side reads** (T9): the shop, the reason, its sale's terms and what support writes to it, never the buyer's words or photos; the buyer, never what the shop answered, but support's decision and its reason.
- **What it can decide** (FQ128): supplied as agreed, and that hold lifts: the pickup, FQ125's 48 hours (from the later of the pickup and the decision) and every other reason still apply; or not, and what remains of the money the partner received is owed back by the rule. No amount is typed, and money paid at the counter stays between the buyer and the shop, noted in the case. A buyer's appeal made before the payout is sent holds the sum again, and its answer may turn the first end into the second. A shop's appeal is read, answered and kept, and moves nothing: the refund it contests leaves with the decision. An appeal made once the payout is sent is a decision after the payout, below.
- **While a payout is on its way, a decision to give back waits for the partner's word,** and so does a correction that touches the shop's share. That word commits first; then a job of its own applies the decision, its case first and its order next (ADR-077). Confirmed, the payout stands, and a decision for the buyer becomes the shop's debt; refused for good, the sum is held again and the decision applies to it.
- **After the payout, nothing is sent back until the money is.** A dispute upheld then writes both what the buyer is owed and what the shop owes, and the refund waits until the whole of that money is at the partner, under the debt's own reference: other buyers' money never pays it. Who bears a loss, and whether a debt may be taken from a shop's next payouts, is for the partner's contract and the shop's terms (spec §17; FQ21, FQ22): here it's recorded and never taken by itself.
- **A payment taken back** (spec §12, §17; F10's half) opens a recovery case and blocks the order's payout. A refund already sent is followed to its end first.
    - **Before the handover,** the order ends, and the reversal is taken from what the order still holds: the funds pending while there's no final price; else the refund not sent yet, which is cancelled or made again for what remains, then the shop's share, since the goods are still in the shop. When that covers all of it, nobody has anything to bear, and the server ends the case itself.
    - **After the handover,** nothing is taken from the shop by the rule: the goods are gone and the money too.
    - **What's left** stays in the reversals to allocate, with its case, until an approved correction says who bears it: a buyer already refunded who took the payment back too, or a shop that handed the goods over. A reversal whose effect isn't clear waits there whole (spec §17).
- **A purchase never collected** keeps its money held, and its deposit is never kept or given to the shop by itself (T43; FQ22).
- **Who acts in Studio:** finance takes, notes and writes in cases about money (a payment, money to get back, a shop's question about a sale or a payout), and in no others; only an administrator decides one or answers its appeal (FQ71). FQ128 also lets finance and support open one. Nothing does yet: the buyer opens it from the payment, the shop from its sale, and the server for money to get back. The pilot will say if Studio needs to.
- **Before giving money back** (spec §17; FQ128): the shop was asked, and answered or had its two days; and the decision says what became of a product already handed over, returned to the shop or never received.
- **A shop's case** belongs to its branch: opened by an owner or a manager for a sale or a restriction, by an owner or finance for a payout. Studio works both kinds in one list, S04's Dossiers.

## 9. Payouts and statements (slices 8a, 8b and 9)

- **The payout account.** The owner gives the network, the number, and whose account it is, theirs or the shop's, with a fresh SMS code; its first payout waits 72 hours (FQ129). **The name sent to the partner is the one Mon Bro verified,** never one typed there, so a stolen phone can't bring payouts to someone else's account. The shop's is its name as approved: slice 8a keeps it with the approval, since `updateMerchant` can change the business's name after. The owner's isn't recorded today, only their identity document: slice 8a adds it to the approval of a dossier (S03) and to shops already approved, with the web lane; until then only the shop's name is offered. The number is sealed until the partner has answered, whatever the answer, or a newer change replaces it, then erased: we keep the partner's reference and the last two digits. The change is audited, every owner of the shop sees it in the app, and payouts wait until it's verified; one already sent goes on.
- **The account is the merchant's; a payout is one branch's.** So a branch's finance person reads its payouts whole and never another branch's sums (T6, T9), and a merchant with three branches receives three.
- **A batch** is prepared by the server once a day for each branch: every payable line reserved under its order's lock, then the batch. A person with finance or administration reads it and sends it (FQ124). A line that becomes blocked leaves the batch at once. The blocking reasons are asked again when it's previewed, and again at the sending, under the locks: if anything moved since the preview, nothing goes (PREVIEW_STALE), so nobody sends a sum they haven't read (contract part 3).
- **Sending** follows a refund's rules: one instruction, one key, a timeout asks. A payout refused for good is closed, and its sales join the next batch once what was wrong is settled: an account the partner can't pay is refused from then on, and the owner gives one again first.
- **A statement** is imported once by its checksum, for one period, and committed whole. Then each line is matched in a transaction of its own, under its order's lock, or its debit's when it has no order: the partner's reference, merchant, currency and amount. Opening balance, plus what came in, less what went out, is the closing balance, and ours must agree.
- **A difference** is one of four: on our side only, on the partner's only, twice, or a different amount. It opens an item with its evidence, who follows it and the next check's date; it blocks that order's payout, and only that one (F13). What ends each, and what may be proposed, is in the contract's plan, part 3 (`stage-4-contract.md`, section 3).
- **Settling a difference:** the evidence that was missing, applied by the one function of section 2; or, for money we should never have received, its return by section 8's rule; or a correction, proposed with its reason and entry, approved by another person (FQ127). Either ends this block and no other: the money leaves only with a later payout, so it's never T43's exceptional release. Alone, the founder can propose one, and the item stays blocked. For Gate B, the `staff` script gives a second test number the finance role.
- **Closed periods don't change.** A statement and its result stay as they were.

## 10. Locks (ADR-077)

After T24's order as it stands, the finance rows take theirs in this order: paid order, the partner's debit, payment attempt, the partner's event, refund, payout account, batch, statement, a difference's item; the journal is only inserted, last. A support case stays first of all, and several of one kind go in code-point order. A batch reads the merchant's verification `FOR SHARE` just before its orders, so a restriction either comes first, and the sending sees it, or waits. So does a suspension from S14, by the switches' own lock, which a sending takes shared before any row. No partner call holds a lock.

## 11. Privacy and tests

- **The matrix** gains every route above, for a guest, the buyer, another buyer, each staff role of the branch, of another branch of the merchant and of another shop, and Studio's three roles, in each state of a payment, a refund, a payout and a dispute.
- **Planted values:** the partner's references, an event's raw body, the payout account's number and its holder's name, a buyer's words in a dispute, a shop's answer, an internal note, a journal account's name, a correction's reason. Each only where section 2 lets it.
- **The money tests, written first from the spec** with the fake clock: the money halves of F01, F03, F04, F05, F10, F12, F13, F14 and F16; section 4's two orders (F09's amounts); a payment taken back before and after a refund, and before and after the payout (F10's half). Their campaign halves come in Stage 6.
- **Races, on two connections:** two callbacks for one debit; a callback against a lookup; two refunds for one remainder; a dispute, a restriction, a statement's difference or a change of account against a batch being sent; a decision against a payout's confirmation; a reversal against a refund; two batches for one branch; two approvals of one correction.
- **After every money test,** a checker reads the whole database: entries balance, our refunds of a debit never pass what it captured, no line is in two batches, no blocked sum was sent, and partner clearing matches the simulated partner's own books.

## 12. Risks

- **R1. Money without a campaign.** Building the order now fixes what Stage 6 must fill. The plan keeps the order small and reads spec §11 and §12 for what a close needs, so that Stage 6 adds a source and changes nothing.
- **R2. A simulation kinder than a partner.** Its outcomes include the unpleasant ones, and the questions sent to partners ask for exactly these: status lookup, one key for one instruction, partial refunds, statements, timestamps. An answer that differs changes the adapter, or comes back to the founder if it changes a promise.
- **R3. A label forgotten.** `simulated` is required in the contract on every record of money, the snapshots of both lanes show it, and Gate B checks it on every screen and report.
- **R4. The dev clock jumps forward** at Gate B: jobs due at once run in order, and the tests jump a day and a week.
- **R5. One person is every role.** The founder prepares, sends and decides alone in the pilot. The exceptional release stays off (FQ23) and a correction needs a second person (FQ127), so the cost is a blocked item, never a lost franc.

## 13. What this plan doesn't build

- A buyer's « Payer », a place, its five-minute hold, the close at the minute, B17 to B21, B24 / Prépayé, M17 / Prépayé: Stage 6.
- A real partner, a real number, any message to anyone (T44, T46; Stages 5 and 8).
- Partial amounts chosen by an operator, an exceptional release, keeping a deposit after a no-show (T43; FQ22, FQ23).
- A saving's correction after a refund, and B27 / Corrigée ou remboursée (Stage 6, section 8).
- Pro's subscription, invoices, exports for an accountant: asked before real money, with the accountant.
