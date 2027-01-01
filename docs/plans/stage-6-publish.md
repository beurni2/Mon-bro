# A Plan d'offre published, and followed by its shop (`api/st6-publish`)

Stage 6's slice 4b (`docs/plans/stage-6-api.md` sections 3, 4 and 10), by the api thread, over the draft's check (`docs/plans/stage-6-checks.md`) and the plan's pool (`services/api/src/campaign-pool.ts`). The switch « Plans d'offre » stays off on `dev` until slice 4c, which ends a plan: until then nothing would give its units back.

## 1. What's added

| Operation | Who | What |
|---|---|---|
| `publishBranchCampaign` (`POST /v1/branches/{branch_id}/campaigns`) | The branch's owner and managers (`publish_offers`) | The draft as its shop read it, named by its hash, becomes a plan; its units leave free stock |
| `listBranchCampaigns` (`GET …/campaigns`) | The same, and finance | The plans not decided yet, the soonest to close first |
| `getBranchCampaign` (`GET …/campaigns/{campaign_id}`) | The same, and finance | One plan as it stands: its numbers, its terms, what stops it |

Anyone else of the shop gets FORBIDDEN; everyone else NOT_FOUND, as for a branch or a plan that isn't there (T7). No answer has a buyer (T9, T13).

Migration 0080: the table `app.campaign`, `campaign.published` in the outbox, and one more case in 0011's rule on archived products (section 4). The contract's `StockMovement` gains the plan's three reasons and its source, `campaign`: **the app reads them first**, or its stock history refuses the page.

## 2. Publishing, in order

1. The policy, before anything is locked (T6, T54). A draft that can't be read, or a registration that never was this branch's, is INVALID_REQUEST.
2. The locks, in ADR-079's order: the zones and the switches, shared; the product, which holds its version; its registration; its stock line; its photo; the shop's file; its address. Then the policy again, at the clock read after them (T1). One lock comes later than its place: the reservations of step 5, taken under the line's lock, which every command that ends one takes first.
3. `mayPublish` (`services/api/src/authz/campaigns.ts`): the function M13 asks. A shop that lacks something, or an address not checked yet, is STATE_CONFLICT.
4. A product merged while this waited: PREVIEW_STALE, since the shop read another one (T64). So is one that another of the branch's plans sells and that hasn't closed: one at a time (FQ175, `docs/plans/stage-6-one-plan.md`).
5. The units of reservations past their deadline go back to free stock (T1, A05). Fewer free units than places: STOCK_CONFLICT with how many there are (A09).
6. The draft is judged again by the same functions as its check. A problem, a hash that moved, or a photo taken down meanwhile, is PREVIEW_STALE: what's published is what the shop read, word for word.
7. In the same transaction: the plan, its units from free to pooled, `campaign.published`, the receipt.

Two presses under one key make one plan. Two plans of one product at once: one is published.

## 3. What a plan keeps

Its row is never changed or removed (T72): the product by its catalog version, condition and photo; the prices, the payment, the numbers and the dates; where to collect, with the hours as they were; the hash; who published it, when. So a shop that moves, or a product renamed, changes nothing for whoever joined (CAT-08). Its state and what stops it are read from the clock, the stock and the switches, never written (T1).

The database holds T31's rules by itself (`app.is_price_schedule` and the table's checks), and that a plan and its units come together: a plan without one unit for each place can't be committed, nor units set aside for a plan that isn't there. A made-up plan is written only beside the simulated partner (T44).

## 4. A product archived while a plan sells it

An archive stops new activity and refuses every movement of the shop's on that product (FQ78). People have paid for a plan's units, though, so a line that holds some still takes a count or a loss, and nothing else. Without it, a broken piece couldn't be said: the plan would go on taking buyers, and its end would free a unit that isn't there. The archive's preview will say how many plans sell the product (parts 2c and 9).

## 5. Tests

- `tests/src/pro/campaigns.test.ts`, over the routes: what's written and answered; each refusal, in its order; the races (two plans of one product, two presses; and, while the publication waits: a shop suspended, a switch turned off, an address moved, whoever presses leaving the shop, a product paused, archived, merged or without its photo, an hour that passes); each reason a plan takes nobody new; the pages, by their close; the plan as its days pass.
- `tests/src/db/campaigns.test.ts`: what the database refuses by itself, rule by rule.
- `tests/src/stock/pools.test.ts`: the product archived meanwhile.
- `tests/src/counter/price-reservations.test.ts`: A09's own numbers, a plan beside ordinary reservations.
- The privacy matrix: the three operations and the stock history, for each role, at each branch, with a planted plan.
