#### 2026-12-27 08:07 UTC · api · api/st6-contract-buyer · PR none

**Did:** what a fresh reading of the whole branch found. The partner's page (`Payment.pay_url`) is given only while the payment is `pending` and its place `paying`: not after the five minutes, the close, the buyer's leaving, or another sum taken. An app that had to send `joinCampaign` again reads its answer as `resumed`. The buyer's fees have one rule, on `CampaignUpfront.fees_xof`: they stay paid once the payment has given a place, and a payment that gives none comes back whole. The buyer's own place and unsettled payment are looked at before any other refusal. Three examples more; one corrected, a payment of another sum than asked, which only Mon Bro can settle; two tests that say which example they check. The reader looked at the corrections again, and their four points are in too.

**Why:** T35: nobody is sent to pay for a place that may be gone, nor told that nothing was taken while a payment isn't settled; spec §13: what comes back is said before the buyer accepts.

**Verified:** the contract's 2,454 tests; the app's shapes against the examples (`apps/mobile/tests/api-shapes.test.ts`); every package's types; `openapi.json`. Before these corrections the web lane tried its two public pages on the branch, and the app lane its slices 2 to 5: nothing differed.

**Not verified:** nothing serves these operations yet (`services/api/src/routes.ts` `PLANNED`).

**Decisions and questions:** a buyer who closes the partner's page without paying can't start again until the partner says that nothing was taken: a question for its contract (FQ21), and the simulated page will end with the five minutes (`docs/plans/stage-6-api.md` section 5). Why a payment was refused isn't in the contract: the partner's reasons come with its contract, and then an optional field (`docs/plans/stage-6-contract.md`).

**Next:** `main` with PR #456 merged in, `ci`, the pull request, the founder's card.
