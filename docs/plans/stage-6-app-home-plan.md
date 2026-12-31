# Stage 6, app: the bon plan on Accueil, from the founder's picture

Branch `app/st6-home-plan`, from `main` at `d61dde6cc`. ADR-106. B04.

**The ask** (31 December 2026, 19:23 UTC, with a picture): « On accueil I want the bon plan to look like this but without the green background ». The picture is `design/reference/screens/founder-plans-d-offre/bon-plan-accueil.jpeg`; its product, prices and « 5/10 » are examples.

**Then** (19:36 UTC), on the first version: « can you propose me something better than this? » Three cards were put to them on a decision card: the photo on the right with a bar across the card (recommended, built while they choose), the photo on top, the first version.

**Then** (19:50 UTC), with a picture of a plan's price panel: « I want the wording to be like this, but remove maximum: 7500 F, because there are so many prices and it becomes confusing. And also during the plan creation remove the prix de depart cause a partir de 1 is already le prix de depart ». So the bar to the next price goes, and the branch covers every place a plan's price is said.

**Built**
- `src/plans/planWords.ts` `priceOf`: three amounts at most, for B04, B15, B16 and B31. `homePlanOf` gives Accueil's card the same.
- `src/screens/HomePlan.tsx`: the card; `src/plans/PlansFlow.tsx` `useHomePlans` gives the plans, chosen and ordered as before. `src/ui/CatalogPhoto.tsx`: the size `side`.
- `src/pro/shopPlanWords.ts`: the shop's own plan and its line in Offres say the same.
- `src/screens/PlanEditor.tsx`, `src/pro/planForm.ts`, `planDrafts.ts`, `planEdition.ts`, `planSaid.ts`: no field for a starting price. A draft that had one loses it; one already sent goes again as it was (T54). A « prix de départ » said aloud is the first price.
- `starting_xof` is read nowhere (`src/api`).

**States:** `B04-plan-en-cours`, `B04-bons-plans-des-zones`; the words change on every B15, B16, M13 and M14 state with a price. At 390 and 320 points and 200 %.

**Tests:** `tests/plan-words.test.ts`, `tests/shop-plan-words.test.ts`, `tests/plan-editor.test.tsx`, `tests/plan-drafts.test.ts`, `tests/plan-said.test.ts`, `tests/plan-guide.test.tsx`, `tests/around.test.tsx`.

**Reviews:** one fresh review of the first version, `4f77c2e`: none must fix, seven points. Corrected: the pill's words broken at 320 points; the partner's fees seen and heard once (T38); a next price under the lowest refused; the count tested from the answer to the page, and a Lab plan without it; stale words (T49, `theme.ts`, two comments); the pill's test name. Most of it left with the bar.

The whole branch at `faa2807`: three to fix, two smaller. Corrected: the sum left at the counter once the price has dropped (then said in one sentence for both, the web lane's); a price of six figures and more broke inside its number beside the product, and is written smaller; a test left stale; the shop's « Le même prix pour tous »; stale words. Kept: Offres' line of an older plan below its minimum says « Prix de départ », since it doesn't have the plan's steps.
