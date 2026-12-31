# Stage 6, app: the bon plan on Accueil, from the founder's picture

Branch `app/st6-home-plan`, from `main` at `d61dde6cc`. ADR-106. B04.

**The ask** (31 December 2026, 19:23 UTC, with a picture): « On accueil I want the bon plan to look like this but without the green background ». The picture is `design/reference/screens/founder-plans-d-offre/bon-plan-accueil.jpeg`; its product, prices and « 5/10 » are examples.

**Then** (19:36 UTC), on the first version: « can you propose me something better than this? » Three cards were put to them on a decision card: the photo on the right with a bar across the card (recommended, built while they choose), the photo on top, the first version.

**Built**
- `src/screens/HomePlan.tsx`: one card for a plan of the buyer's and for another. `src/plans/planWords.ts` `homePlanOf` writes it; `src/plans/PlansFlow.tsx` `useHomePlans` gives them, chosen and ordered as before.
- `src/ui/CatalogPhoto.tsx`: the size `side`, as wide as its column and as tall as the product needs.
- The next price's count: `next` on a plan's line, optional (`src/api/plans.ts` `card`, `src/api/shapes.ts` `isCampaignCard`). The server doesn't send it yet: the api lane adds it to the contract's `CampaignSummary` in a pull request of its own. Until then the bar is that of all the pieces, with « Peut encore baisser à … ».

**States:** `B04-plan-en-cours` (one of theirs, then another), `B04-bons-plans-des-zones` (neither theirs). At 320 points, and at 200 % with the product over the words.

**Tests:** `tests/plan-words.test.ts` « Accueil's card … », `tests/api-shapes.test.ts` « a card's next price … », `tests/around.test.tsx`, `tests/participation.test.tsx`.

**Review:** one fresh review of the first version, `4f77c2e`: none must fix, seven points. Corrected: the pill's words broken at 320 points; the partner's fees seen and heard once (T38); a next price under the lowest refused; the count tested from the answer to the page, and a Lab plan without it; stale words (T49, `theme.ts`, two comments); the pill's test name. Answered: « Prix maximum » doesn't add « par pièce », the words of the plan's own page.
