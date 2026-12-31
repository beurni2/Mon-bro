# Stage 6: the shop's price without the plan

**Undone on 31 December 2026 (ADR-107, `docs/plans/stage-6-first-price.md`).** What follows is how it was.

Api lane. The founder, 29 December 2026, 04:37 UTC: « and i want people to [see] the 15000 F as the original starting price »; then, at 04:40, « Its normal price, up to double » (FQ154). Sources: those two; ux §11; T28, T31, T38, T59; ADR-085, ADR-087. One migration, `0105_starting_price.sql`. The screens are the app lane's, the public page and Studio the web lane's.

## What it is

`starting_xof`, optional: what the shop asks for one piece without the plan. On the founder's own plan, 15 000 F CFA beside 14 000 at most, 13 000 and 12 500. Nobody pays it.

| Rule | Where |
|---|---|
| Above the plan's highest price (`too_low`, `least` one franc more), and at most twice it (`too_high`, `most`). Judged beside the first price as soon as that one is typed, whatever the other rows say | `judged` (`services/api/src/campaign-terms.ts`) |
| In the preview's words and in the terms' hash; a draft without one has the hash it had | `willSay` (`services/api/src/campaign-drafts.ts`) |
| Kept with the plan's terms, above its first price, whatever server writes it | `app.campaign.starting_xof` (0105) |
| Read on a plan's line and page by buyers and guests, its shop and Studio. For a plan from before, with a dearer price for fewer buyers than its minimum, that price, within the same limit; none when that price is the one paid in full | `startingOf` (`services/api/src/campaign-view.ts`) |
| In no other amount: not a step, not the maximum, not what's left, given back or matched on a budget | nothing else reads it |

A checkout's quote doesn't have it, nor does a purchase, a receipt or « Mes économies », which counts only a dated price of another shop (T45, FQ109). A plan's terms said in words don't fill it: the shop types it, so no instruction of the model changes. When they name it (« prix de départ », « prix normal »), every price heard beside it is left to the shop, since it may mean the first one buyers pay (`STARTING_PRICE`, `services/api/src/ai/campaign.ts`).

The contract's two descriptions of the price now say « Prix provisoire », the app's shorter words (its ADR-086), after the founder's « and make sure to make less confusing » of 04:39 UTC the same day. No answer and no push had the longer ones.

## Order

One optional field more in the answers, so the pages on `main` go on as they are, and each lane shows it when it's ready. The shop's form sends it only once this is on `main`. While the new server takes over, the older one refuses a draft that has it as a request it doesn't know, and the same press works a moment later (T59).

## The tests

- `services/api/src/campaign-terms.test.ts`: each bound to the franc; it changes nothing of what a piece brings, of the deposit nor of the full price.
- `tests/src/pro/campaign-drafts.test.ts`: the preview's words, both refusals, and the hash that moves with it.
- `tests/src/pro/campaign-reads.test.ts`: a plan with one and the same without; the founder's own, for buyers and its shop; one from before at twice its highest price, and none a franc above; none for a plan paid in full from before.
- `tests/src/pro/studio-campaigns.test.ts`: Studio's line and page.
- `tests/src/db/campaigns.test.ts`: what the database takes and refuses.
- `tests/src/privacy/world.ts`, `tests/src/privacy/matrix.ts`: each planted plan has one, its own, read by everyone on a published shop's plan, by no checkout, and only by its shop and Studio otherwise; each draft has one too.
- `packages/contracts/src/campaign-examples.testing.ts`: in every example, above every price and at most twice the highest.
