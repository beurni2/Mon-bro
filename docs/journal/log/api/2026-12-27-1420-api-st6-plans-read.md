#### 2026-12-27 14:20 UTC · api · api/st6-plans-read · PR none

**Did:** Stage 6's slice 5, the Plans d'offre as buyers and guests read them (`docs/plans/stage-6-reads.md`): `listCampaigns`, `getCampaign`, `getMyCampaign`, `listMyParticipations`, empty until someone can take a place, and a shop's plans on its public page (`services/api/src/campaigns.ts`, `campaign-view.ts`, `storefront.ts`). One rule says whether everyone may read a plan (`campaignPublic`, `authz/campaigns.ts`). A saving may say `refunded_xof` and `corrected_at` in the contract, which the app asked for (B27); nothing sends them yet. In the privacy matrix, no sign-in code is drawn any more that an amount in the database, or a sum the server makes of them, holds (`keepApartFrom`, `tests/src/privacy/world.ts`). Recorded: PR #470's merge.

**Why:** the app's « Bons plans » and the public page W01 are built on the mock and wait for these reads. Two runs of `ci` in a day had met a code in a shop's sum by chance.

**Verified:** `tests/src/pro/campaign-reads.test.ts`, over the routes: zones, order, pages with a plan that ends between two; a plan published as it's read; each state; a shop whose page isn't public; what each answer never says. The whole privacy step with the reads' rows. For the codes: every amount of the money's answers looked up in one run, none left out (`tests/src/privacy/harness.test.ts` holds the rule). The contract's tests, and the types of every package. A fresh reader for the reads, every finding corrected.

**Not verified:** on `dev`: « Plans d'offre » is off there, so no plan is published yet, and « Paid joins » stays off until a buyer's money can follow the close (7d).

**Decisions and questions:** FQ134 (the soonest to close first) and FQ143 (a plan that takes nobody new stays shown) by their defaults.

**Next:** `ci`, the pull request, its merge on the coordinator's go; then joining and paying (`api/st6-join`).
