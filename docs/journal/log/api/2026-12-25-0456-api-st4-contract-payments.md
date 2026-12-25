#### 2026-12-25 04:56 UTC · api · api/st4-contract-payments · PR none

**Did:** Stage 4's contract, part 1 (`docs/plans/stage-4-contract.md` section 1): thirteen operations in `packages/contracts`, each in `services/api/src/routes.ts` `PLANNED`. A buyer's payments (`listMyPayments`, `getPaymentAttempt`, `checkPaymentAttempt`); the partner's messages (`receiveProviderEvent`); Studio's payments and refunds (`listStudioPaymentsToCheck`, `searchStudioPayments`, `getStudioPayment`, `checkStudioPayment`, `listStudioRefunds`, `getStudioRefund`, `reconcileStudioRefund`, `followStudioRefund`, `relaunchStudioRefund`). Beside them, all optional: a case about a payment (the kind `payment_problem`, `payment`), which the API refuses until `api/st4-disputes`; `StudioOverview.finance`. Recorded PR #370's merge and the approval of ADR-076 and ADR-077.

**Why:** the app and web lanes build B28, S09 and S10 on the mock while the server is written (`docs/plans/stage-4-api.md` section 6).

**Verified:** `packages/contracts` (1,993 tests, `payments.test.ts` among them), `services/api` `app.test.ts`, the app's `api-shapes.test.ts`, Studio's 1,274 unit tests, `tests/src/support/cases.test.ts` (32, on Postgres), types, lint. A fresh review found no leak and twelve points, three of them serious; each is fixed: another sum than asked read as « confirmé »; a refund could be made again although the partner had taken the payment back; no reason fitted a debit nobody asked for.

**Not verified:** nothing serves these operations yet, and no page reads them. The two examples of a case about a payment aren't in the mock: the app refuses a kind of case it doesn't know (`fixtures/payments.ts` `PAYMENT_CASES`). On `main` after PR #370: `ci` 51727450292 and `deploy-dev` 51727450344 were running when this was written.

**Decisions and questions:** none new. A refused refund keeps its amount reserved until it's made again or cancelled, where section 8 of the api lane's plan freed it at once: safer, and said in the contract's plan.

**Next:** `ci`, `web` and `app` on this commit, then its PR; then part 2 (`api/st4-contract-settlements`), and beside it the simulated partner (`api/st4-partner`).
