#### 2026-12-25 13:19 UTC · api · api/st4-payment-reads · PR none

**Did:** Stage 4's slice 5b (`docs/plans/stage-4-payment-reads.md`), seven operations of the contract on slice 5a's payments. `services/api/src/money/payment-reads.ts`: `listMyPayments`, `getPaymentAttempt` and `checkPaymentAttempt`, for the order's buyer alone (`payment.own`). `services/api/src/studio-payments.ts`: `listStudioPaymentsToCheck`, `searchStudioPayments`, `getStudioPayment` and `checkStudioPayment`, and « Finances » in `getStudioOverview`, for finance and administration. `services/api/src/money/shares.ts`: where a shop's money of one order is, and what holds it. Migration 0060: an index, the searches' limit, four lines of the audit trail. A person's question to the partner gives up after five seconds, and the worker then asks again 15 seconds after it.

**Why:** a buyer must read what became of their money without the shop or a stranger ever reading it (T7, T9), and Studio must see at once what's to be settled (spec §15, §19).

**Verified:** in the session: `payment-reads.test.ts` 31 of 31; the other money tests 296; the closed database, migrations, upgrade, the overview and the money's tables 96; the privacy matrix, its scanner and harness 60 (its last run after planting two operators' names in a payment's history, which finance and administration both read: until then the matrix passed or failed by how fast it ran); the API's unit tests 772, the contract's 2,342, Studio's 1,451; types and lint. An independent review found no leak and four defects, each corrected with a test: a slow partner's answer lost for hours, the shop's own reasons shown before a sale's time, a hold that never lifted, a search that read every payment. 15 faults planted one by one, each caught.

**Not verified:** anything on `dev`, which has no partner until `api/st4-money-script`; a real partner (T44).

**Decisions and questions:** none new. FQ125's 48 hours are one value until slice 8b writes them in each order's terms, before any order is sold (`stage-4-payment-reads.md` section 3). The later migrations of `docs/plans/stage-4-api.md` move by one: refunds take 0061.

**Next:** `ci`, the PR and its merge; then `api/st4-money-script`.
