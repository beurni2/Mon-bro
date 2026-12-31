#### 2026-12-31 02:04 UTC · api · api/st6-pieces-said · PR none

**Did:** `quantity`, optional, on `BranchBlockedSale`, `BranchPayoutSale`, `StudioHeldSale`, `StudioPayoutSale`, `StudioRefundSummary`, `StudioRefund`, `StudioPaymentFound`, `StudioSupportSubject` and `PurchaseSummary`. For a plan's sale it's its place's own number (`app.participation.quantity`, one row at most for an order), 1 for an order that came from no plan; for a purchase and a case, the reservation's. Absent where no product is named: a debit no order explains, a case about a request. The projections and the leak scanner's lists take that one field each. Studio's S04, S09, S10 and S11 say it beside the product once there are several (`soldOf`, `apps/studio/src/payments.ts`; the web lane's patch of its own files). No migration. Also recorded here: the merge of the server for several pieces (PR #589).

**Why:** the app lane, reading its own « Bloqué » (M18): a blocked sale names a product and an amount without saying they're for two pieces. The same gap was in the other answers that name a sale. A shop, finance or a buyer would have taken « Ventilateur, 30 000 F CFA » for the price of one (T38: nobody works a sum out, nor guesses what it's for).

**Verified:** in the session, on Postgres: `campaign-pieces` (24), `price-reservations` (55), `cases` and `purchases` (61), `refund-reads` and `payment-reads` (48), `branch-money` and the payouts' reads; each new assertion reads a sale of two. The contract's 2 706 tests, Studio's 1 787, the site's 110 and the app's 5 826; the whole privacy matrix and leak scanner. A fresh reader, twice. The web lane's own: 243 of Studio's browser tests and a separate review.

**Not verified:** nothing on `dev`; the app's pages don't say the number yet (the app lane's next part).

**Decisions and questions:** None.

**Next:** `ci`, the pull request, the founder's card, the coordinator's slot, after the app's PR #590; then tell the app lane, whose « Bloqué » will say the number, and the web lane, which records it.
