# Stage 2, after slice 4: the version before, as the buyer compares it (`api/st2-offer-previous`)

A small change to slice 4's offers (`docs/plans/stage-2-offers.md`), promised to the app lane on 2026-12-15 at 03:15 UTC for its B09 "Comparer les changements" (its slice 6b, `app/st2-offers-compare`), before slice 5. Sources: spec §5 (an offer's terms, the comparable total), ux B09 (Offre modifiée); T8, T26, T27, T54, T73.

## 1. Why

The app lane asked two things of `getOffer`'s and `listIntentMatches`' `previous` (the contract's `OfferVersion`):

- **Its quantity.** A buyer's edit may change the request's quantity, and the shop's reconfirmation answers it (T26), so the version before may be for another quantity than the current one. The contract kept the unit price, the fees and the total, but not the quantity. The total is the unit price times the quantity plus the fees (0025's `offer_version_total` check), so the app could derive it, but the comparison should read it.
- **A version above the budget.** The buyer never lists or reads an offer whose total is above the request's budget now (T8). Its version before could be: a shop that first offered above the budget and then revised under it, or a budget the buyer lowered between the two versions. Showing it would put terms above the budget in front of the buyer, which the rule keeps out of their results.

## 2. What changes

- **`packages/contracts/src/schemas/intents.ts` `OfferVersion`:** `quantity`, after `product` as in the offer's own fields (T73). Optional in the contract, so that the other lanes' typed fixtures still compile; every answer made since carries it (a decline's replay answers as first made, so one stored before this change has none). Its description says the version is left out while its total is above the budget now.
- **`BuyerOffer`'s `received_at` and `revised_at`,** described as they are: `received_at` is the first send, which for an offer first sent above the budget is earlier than the buyer could read it (the budget's history isn't kept, so "when the buyer could first see it" can't be read back; FQ61's receipt order stays the first send); `revised_at` alone isn't a change the buyer saw, so B09's Offre modifiée compares only with `previous`.
- **`services/api/src/offer-states.ts`:** `previousVersions` reads `ov.quantity`; `comparablePrevious(row, previous)` keeps the version before only when its total is at most the budget now (`withinBudget`'s own test). Read at each read, so a budget raised over it shows it again.
- **`services/api/src/offers.ts`:** `getOffer` (and `declineOffer`'s answer, both through `buyerRead`) and `listIntentMatches` pass the version before through `comparablePrevious`. `declineOffer`'s receipt keeps its answer as projected (T54), and `finishBuyerOffer` runs for a replay too: it reads the request's budget after the commit and leaves a stored version before out once its total is above it, as a fresh read does (`withinBudget`, the one test). A replay never adds what its receipt didn't keep.
- **The projections:** `OfferVersion` names `quantity` in `services/api/src/authz/projections.ts` and in the leak scanner's copy (`tests/src/privacy/scanner.ts`): the buyer's own request's quantity, which the current offer already carries.
- The contract's example (`packages/contracts/src/fixtures/intents.ts`) and `openapi.json`.
- Nothing changes for a branch: its offer never carried the version before, and reads the same whatever the budget (T8).

## 3. Tests first (`tests/src/requests/offers.test.ts`)

- "compares with the version before at its quantity, and leaves it out while its total is above the budget now…": a request for one unit, then two; the version before at one unit, its fields in the contract's order; a budget lowered to the version before's total keeps it (at most the budget), one franc under leaves it out of the read and the list, the cards otherwise alike; raised again, it shows; a decline answers with it, the same key replays it, the replay leaves it out once the budget is under it again and answers as first made, in the same order, once it's raised again; the branch reads none of it.
- "shows an offer its shop revised from above the budget to under it without the version above…": hidden as a missing offer at version 1, read and listed at version 2 without a version before, its `received_at` the first send and its `revised_at` the revision, and nothing of version 1's price (the budget's own figure, as a sentinel) anywhere in the answer; declined so, without it, and its replay too; a budget raised over it shows both versions to a read, while the decline's replay still answers as first made.
- The reconfirmation test reads `quantity` on both versions.
- Each fails on `main`'s code (checked by putting `main`'s `offers.ts` and `offer-states.ts` back), and the decline's replay fails without `finishBuyerOffer`'s check.

## 4. Order of commits

1. This plan, the journal recording PR #159's merge, its runs and the `keys` run on `dev`; the change and its tests.
2. The fresh review's fixes, if any; the PR's number.
