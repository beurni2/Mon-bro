# Stage 4, the contract: api slices 2a and 2b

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
- **A refund that waits for a shop's money** (`awaiting_recovery`; FQ128) is `due`, never late, in the buyer's payment, in Studio and on the case. The decision resolves the buyer's case, so it can be read and contested; the payment still leads to it while the refund waits. What the shop owes is a recovery case of Studio's own (spec §17), in part 2.
- **`Payment.problems`** says what a case may be opened for now, so no app works that rule out, and is empty while one is open.
- **What Studio lists** is what needs someone: `listStudioPaymentsToCheck`, bounded, with what's wrong, since when and who acts next (the web lane's ask; studio §9.1). Everything else is found by one whole reference. A shop has no reference: its page and its payouts lead there.
- **The order's own reference** (« Vente … ») is the one its shop reads, in part 2. It's never the payment's.
- **A debit we never asked for** is a payment with no account, no kind, no order and no amount asked, so those fields are optional in Studio's shapes.
- **The shop's share** of an order is in part 1, with every reason that holds it, before any payout exists (the web lane's ask).
- **À traiter's counts** are in `StudioOverview.finance`, beside `queues`: a new queue name would break Studio's exhaustive table. Part 2 adds payouts and differences there.
- **The partner's message** has no body in the contract: its fields are the partner's own. A bad signature answers UNAUTHENTICATED; a provider this environment doesn't have, NOT_FOUND.

**A case about a payment** (B30; spec §17). `SupportCaseCreate` takes the kind `payment_problem` with `payment` (`payment_id`, `problem`) and no subject. `SupportCase` and its summary carry `payment`: our reference, the problem, the product, the shop, what was decided and whether the refund waits. It stands beside `subject`, whose closed type the app reads exhaustively; `resolution.outcome` stays `closed`.
- Until `api/st4-disputes` serves it, the API answers INVALID_REQUEST naming `kind`, or `payment` with another kind, and writes nothing.
- The app refuses a kind of case it doesn't know, so the mock has no example of one yet. Two are written and checked (`fixtures/payments.ts` `PAYMENT_CASES`); they join `getSupportCase`, `listMySupportCases` and `createSupportCase` once the app reads the kind.
- Studio's side of it (S07) is part 2's.

**Changed, all optional,** so no other lane's code breaks: `SupportCaseCreate.payment`, `SupportCase.payment`, `SupportCaseSummary.payment`, `StudioOverview.finance`; and one value more, `payment_problem`, in `SupportCaseKind`.

## 2. Part 2, `api/st4-contract-settlements`

To come: the shop's finances and payouts, the payout account, the shop's cases, Studio's disputes, payouts, statements and measures, and a proof's upload (plan section 6).

## 3. Tests first

- `packages/contracts/src/contract.test.ts`: every endpoint's rules for the thirteen operations (254 now); a case's new fields pinned for its buyer.
- `packages/contracts/src/payments.test.ts` (new): the operations and who may call them; no amount in any command; a buyer's payment and refund pinned field by field, with nothing of the partner's, the journal's or Studio's; the partner's references reach Studio's finance alone; `simulated` required on every record of money. The examples add up: what went back and what's owed are their refunds' sums and never pass what was taken; the balance at pickup; the difference; the shop's share; a refund's six sums. They agree with themselves: a sum in doubt is never `confirmed`, a confirmed payment has its time, one to be checked can be, a debit without a place is owed back whole, a refund is late 24 hours after it's owed and not before, waits only while due, and is offered again only once the partner said the first failed, for the same sum owed since the same moment. The commands refuse a phone number's field, another operator, an amount.
- `tests/src/support/cases.test.ts`: a case about a payment is refused, a stranger first, and nothing is written.
- `packages/contracts/src/mock.test.ts`, `services/api/src/app.test.ts`: the mock answers each; each is planned, none registered.
- `apps/mobile/tests/api-shapes.test.ts` (the app lane's) passes on the new examples.
