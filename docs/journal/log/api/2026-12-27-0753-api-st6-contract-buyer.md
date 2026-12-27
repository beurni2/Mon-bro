#### 2026-12-27 07:53 UTC · api · api/st6-contract-buyer · PR none

**Did:** three things the app lane asked for as it built its pages on this contract (`packages/contracts/src/schemas/campaigns.ts`, `payments.ts`). `CampaignJoined.resumed`: joining gave back a place this buyer already had. `Participation.reservation_id`, beside `purchase_id` and never without it. And in words, what a buyer reads once they have left: the partner's page (`Payment.pay_url`) is gone at once, even while the payment may still be checked; `back_if_cancelled_xof` is the product's money, without the buyer's fees.

**Why:** a buyer who comes back from another phone may have paid already, so the app mustn't open the partner's page by itself (T35); « Voir mon retrait » (B21) opens the reservation, with its code; and nobody is sent to pay for a place they have left. No refund gives fees back until the partner's contract says so (`docs/plans/stage-4-contract.md`; `services/api/src/money/paid-orders.ts` `endOrder`); the pilot has none (spec §13).

**Verified:** the contract's 2,453 tests, among them three on these points: `packages/contracts/src/campaigns.test.ts` ("says when joining gave back the place…", and every place the mock shows) and `payments.test.ts` ("in the partner's page…"); `openapi.json`; every package's types.

**Not verified:** nothing serves these operations yet (`services/api/src/routes.ts` `PLANNED`).

**Decisions and questions:** None.

**Next:** a fresh review of the whole branch; `main` again once PR #456 is on it; the pull request.
