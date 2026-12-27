#### 2026-12-27 11:01 UTC · api · api/st6-contract-shop · PR none

**Did:** Stage 6's slice 2b, the contract of the Plans d'offre for a shop (`docs/plans/stage-6-contract.md` section 2): `getBranchCampaignReadiness`, `previewBranchCampaign`, `publishBranchCampaign`, `listBranchCampaigns`, `getBranchCampaign`, `cancelBranchCampaign` and `reportPurchaseNotSupplied`, each with its examples and in `services/api/src/routes.ts` `PLANNED` with the slice that builds it. A plan's purchase is a reservation of a fourth source, `campaign`. `listBranchPurchases` takes `campaign_id`. Recorded: PR #462's merge; the reading of Le Prix du Jour's 75 sentences (`docs/plans/stage-3-price-evaluation.md` section 9).

**Why:** Espace Pro's pages (M13 to M18) can then be built on the mock while the server is written.

**Verified:** the contract's tests, where every example of a plan is recomputed with the domain's arithmetic; the types of every package, the app's shapes, the API's routes, the copy lint, `openapi.json`; `tests/src/counter/purchases.test.ts` with `campaign_id`. The web lane tried it on `main`: the site's and Studio's types and unit tests pass without a change. A fresh reader, twice, every finding corrected.

**Not verified:** nothing serves the seven operations yet.

**Decisions and questions:** FQ140's default stands: the owner and managers alone say a sale can't be supplied. The plan's three stock reasons are named in the description only, until the app reads them.

**Next:** the contract's third part, Studio's, on this branch; `ci`, the pull request, its merge on the coordinator's go; then the plan's units in the stock (`api/st6-pool`, 0079).
