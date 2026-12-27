#### 2026-12-27 11:18 UTC · api · api/st6-contract-shop · PR none

**Did:** Stage 6's slice 2c, Studio's part of the Plans d'offre contract (`docs/plans/stage-6-contract.md` section 3): `listStudioCampaigns`, `getStudioCampaign` and `decideStudioCampaign`, in `services/api/src/routes.ts` `PLANNED`. A plan's page is in counts: its places, its pieces, its close, its pickups. A stop and a cancellation give a reason that the shop reads (`BranchCampaign.stopped`, `cancelled.reason`). `StudioPaidOrder.campaign_id` and `CatalogArchivePreview.affected.campaigns` are optional. `listStudioSupportCases` and `listStudioPaymentsToCheck` take `campaign_id`, and list nothing with it: no payment comes from a plan yet.

**Why:** S06 can then be built on the mock. It goes with the shop's part, in one pull request, since both only declare.

**Verified:** the contract's tests, the types of every package, the app's shapes, the API's routes, the copy lint; `tests/src/support/cases.test.ts` and `tests/src/money/payment-reads.test.ts` with `campaign_id`. A fresh reader: no leak, no breaking change, 16 findings, each corrected.

**Not verified:** nothing serves the three operations yet.

**Decisions and questions:** the page has counts where spec §19 says "roster": T13 keeps who takes part off a page that doesn't need them. An administrator may cancel a plan until it's decided, its check included (FQ143). `late` begins a minute after the hour the price was expected.

**Next:** `ci`, the pull request, its merge on the coordinator's go; then the plan's units in the stock (`api/st6-pool`, 0079).
