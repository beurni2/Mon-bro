# Sample members for a Plan d'achat on `dev` (`api/st7-sample-members`)

Stage 7's slice 8 (`docs/plans/stage-7-api.md` section 9; ADR-009, ADR-076; P01, P04; T12, T13, T29), by the api thread. A Plan d'achat says how many people want a product, and `dev` has a few test accounts. This slice gives the script `money` three acts that have the sample buyers of `docs/plans/stage-6-sample-buyers.md` join one, so that the founder can read « 47 acheteurs intéressés » and answer as a shop. No route, and no change to the workflow `ops`, whose `play` already takes any act. Section 5 is apart: one small thing the app asked for.

## 1. The three acts

| Act | Takes | Does |
|---|---|---|
| `interest` | `plan` (the Plan d'achat's id, in its page's address), `people` (1 to 60) | The next samples that aren't in it join, each for one of its zones, in turn |
| `lose-interest` | `plan`, `people` | The last ones to have joined leave it |
| `demand` | `plan` | Says where it stands, in what everyone reads of it: whether it's open, how many are interested, how many offers answer it |

For example `interest; plan=pa_…; people=46`.

## 2. How they join

As the app does, by the API's own routes, with the accounts and the sessions of `docs/plans/stage-6-sample-buyers.md` sections 2 and 3: whatever refuses somebody refuses them, and the first refused stops the rest. From a plan Mon Bro removed, nobody leaves this way: its page is gone. Being interested costs nothing and holds nothing (T29). The same accounts then `join` the Plan d'offre that answers it, when it's asked for, so a shop sees fewer people still wanting the product as they pay (ADR-112).

It prints how many joined or left, and what everyone reads of the plan: never who, nor how many can collect in a zone, which only shops read (T12, T13). A run's page is public.

## 3. On `dev`

Each run needs the founder's own yes, and « Plans d'achat » on.

## 4. Tests

`tests/src/requests/sample-members.test.ts`: they join in each zone in turn, leave and come back; nobody has a number, an order or a session left; the last to have joined leave first; a plan that's closed, removed, without an open zone or that isn't there; a detail that's missing, too large or another act's; and nothing printed names anyone.

## 5. Also in this slice: a product suggested while starting a plan

B32 begins with the product. When the catalog lacks it, it can be suggested there, as in Trouve-moi ça and Le Prix du Jour (cat §6.3). `SuggestionFeature` gains `buying_plans`, and migration `0125` lets the table hold it, so that Studio and the buyer's page can say where the product is awaited (T66). It's written once, as `daily_prices` is. Nothing else changes: a suggestion still starts no plan and reaches no shop. Until their own lanes' slices, the app and Studio read one as Trouve-moi ça's, as they read any without a feature: the app learns the value before it sends it, or with it, and Studio's page gains its words.

Tests: `packages/contracts/src/contract.test.ts`; `tests/src/catalog/suggestions.test.ts`, kept for its buyer and Studio; `tests/src/db/catalog-suggestions.test.ts`, never changed after.
