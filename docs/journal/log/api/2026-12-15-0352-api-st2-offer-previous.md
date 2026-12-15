#### 2026-12-15 03:52 UTC · api · api/st2-offer-previous · PR none

**Did:** Recorded PR #159's merge (`11ea10c`), `main`'s `ci` and `deploy-dev` on it, and the `ops keys` run on `dev` (run 49458162980: `PICKUP_KEY` staged on `monbro-api-dev`, every other key kept). Added `docs/plans/stage-2-offer-previous.md` and built it: `OfferVersion.quantity` in the contract, `offer-states.ts` `previousVersions` and `comparablePrevious`, `offers.ts` `buyerRead`, `listIntentMatches` and `finishBuyerOffer` (`previousWithin`), the whitelist and the scanner's copy, the example and `openapi.json`, `received_at` and `revised_at` described as they are; two new route tests and the reconfirmation test's `quantity`.

**Why:** the app lane's B09 comparison (its slice 6b) needs the quantity each version was for, and a version above the budget now must stay out of the buyer's comparison as an offer above it does (T8, T27); promised before slice 5.

**Verified:** in the session against Docker's Postgres 17.11: `offers.test.ts` 28 tests (the two new ones fail on `main`'s code); the privacy suite, 52 tests; `services/api` 224 unit tests; root `typecheck` and `lint`; `openapi.ts check`; the copy lint. On `dev`: `deploy-dev` 49455441588 (the probe 95 of 95); the `keys` run's four lines.

**Not verified:** `ci` on this commit. The app's reading of `quantity` and of a missing `previous` (the app lane's slice 6b).

**Decisions and questions:** `quantity` optional in the contract, for the other lanes' typed fixtures; every answer made since carries it. A decline's replay answers as first made, never adding a version its receipt didn't keep. `received_at` stays the first send: the budget's history isn't kept, so when the buyer could first read an offer can't be read back.

**Next:** `ci` green on this commit; open the PR, assign, subscribe; the journal-only commit with its number; the founder's card; after the merge, tell the app lane; then slice 5.
