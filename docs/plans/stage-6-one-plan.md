# One Plan d'offre at a time for a product, at a price the shop's own day allows

Shared, 1 January 2027. The founder's answer of that day on two rules proposed to them (FQ175): **one plan at a time for one product at one address, and a plan's first price never above the shop's own price that day.**

Sources: that answer; spec §10.1, §10.2; M13; T1, T2, T17, T31, T54; ADR-085, ADR-095; `docs/plans/stage-6-checks.md`, `stage-6-publish.md`.

## One at a time

- A branch's product, by its exact variant and its condition, is **already planned** while one of that branch's plans sells it, hasn't reached its close (the database's clock, T1) and wasn't cancelled. From the close on, another may be published, while the last payments of the first are still checked.
- The draft's check says it on the product: `already_planned`, before the photo and the terms, since nothing the shop would type changes it.
- `publishBranchCampaign` asks again once it holds the product's stock line, which every publication of that product at that branch locks: of two at once, one is published and the other answers `PREVIEW_STALE`. It's asked before the units are counted, so a shop whose units are all in its first plan reads the reason that counts.
- No constraint in the database: « at a time » depends on the clock, and the lock is enough. Plans published before this rule stay, two of the same product included.

## The first price

- `dayPrice` (`services/api/src/authz/prices.ts`) gives the branch's own price of that variant, by the one rule that decides whether a price counts (`app.price_lines`, T2): one that counts now, or that would but for a free piece, since the plan itself may hold them all. Le Prix du Jour prices new products only, so a used one has no such limit; nor has a product without a price that day.
- The first price, for one piece, is the plan's highest (ADR-085, ADR-095). Above the day's price, the draft answers `above_day_price` on that row, with the day's price as `most`. At it, or under it, nothing is said. The next prices must fall from it, as before.
- A publication judges the terms again, so a price lowered since the check answers `PREVIEW_STALE`. Nothing is judged after: the plan's terms never change (T31).

## The app

- M13 on a product already in a plan: « Ce produit a déjà un Plan d'offre », why, and « Voir les Plans d'offre ». New state `M13-deja-un-plan`.
- On the prices: « Il ne peut pas dépasser votre prix en boutique : 14 000 F CFA. » under the first one, gone as soon as it's corrected. New state `M13-au-dessus-du-prix-du-jour`.
- After a publication or a cancellation, what the phone had been told of that product is forgotten and read again.
- The choice of the product doesn't say which ones have a plan: the next page does, with the way to it. Marking them would take one more read on a page that has none.
- An app from before this can't publish against the rules either, but doesn't say why: it takes a planned product for one that isn't on sale, and « Continuer » stays on the prices without a word. So its update is published as soon as the server has the rules.

## Tests

- `services/api/src/campaign-terms.test.ts`: the two problems, at the limit and one franc over it, half typed, beside another problem.
- `tests/src/pro/campaign-drafts.test.ts`, « what the same address says of the product elsewhere »: a price that counts, one over its 24 hours, none free; a plan open, scheduled, closed, cancelled, at the other address, of the other condition.
- `tests/src/pro/campaigns.test.ts`: two publications at once for one product, a second one under another key, and a price lowered after the draft was read.
- The privacy matrix: both routes, on a product already in a plan, for each role. It says who is told what; the tests above hold the rules.
- The app: `apps/mobile/tests/plan-form.test.ts`, `plan-editor.test.tsx`, `shop-plan.test.tsx`.
- Tests that made several plans of one product at one shop now give each its own, as shops must.
