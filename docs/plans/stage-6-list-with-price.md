# Stage 6: a shop lists a product on one page, with its price

Api lane. The founder, 29 December 2026: a shop owner listing products must find it simple, easily understood and professional; then, at 08:15 UTC, on the app's proposal of a shorter way, « Build it, price on every product », whose card said « Any price a shop types shows to buyers for 24 hours ». Sources: those two; cat §5.1, §5.2, §9.1 to §9.3; spec §6, §9; M07, M08; T1, T2, T6, T7, T20, T22, T24, T54, T64, T65, T72; FQ35, FQ108; ADR-044, ADR-045, ADR-052, ADR-071, ADR-090; the app's screens are its own ADR-089. Two branches: `api/st6-list-with-price-contract` (this plan, the contract and its mock), then `api/st6-list-with-price` (the server, migration `0106`).

## What it is

The shop searches, opens the product, types its price and how many it has, and saves once. Both are optional. Today it registers the product, then waits for Studio to follow it, then prices it on another page, then counts it on a third.

| Operation | What it does |
|---|---|
| `listBranchProducts` (changed) | Each line of Mes produits with its `price` and its `stock`. A new answer, `BranchListedProductPage`; Studio's own list of a shop's products keeps the old one and says neither |
| `getBranchProduct` | One product for its page: the catalog's entry with its photographs, and for each condition the registration, the price and the count, each with its version, also after a removal |
| `saveBranchProduct` | The registration, the price and the count in one transaction, under one `Idempotency-Key` and one version for each part |

**`price` is there exactly when the reader may give one.** So the page has one rule: a price in the answer, a box; none, no box. It's absent for a cashier (no `confirm_prices`), a paused, a removed or an archived product, and:

- when no price of the branch can reach buyers: `prices_hidden_reason` says why, for the whole page;
- when this product can't have one: `no_price_reason` says why, `used` (FQ108), `not_exact` (`packGaps`) or `stopped` (by Studio).

Both reasons are for those who hold `confirm_prices`, as M08's are.

## A price on every new product (ADR-090)

- **A pack no one follows yet is followed by a shop's first price,** in the same transaction: published, active, sold new, without a gap. Nobody at Studio needs to have chosen it.
- **Studio still follows and stops.** It follows a pack before any shop has a price, so that buyers can ask for one. One it stopped stays stopped: a shop's price is refused until Studio follows it again. `StudioDailyPack` says who started it (`followed_by`) and, once stopped, when (`stopped_at`).
- **A shop's start leaves the entry's version alone,** unlike Studio's own: first prices come right after a publication, when an administrator may be correcting the entry, and nothing they edit has changed. An archive or a merge previewed before it is still stale, since each compares what rests on the pack.
- **The rest of the rule is untouched** (`app.prices_shown`, `app.price_lines`): 24 hours, a free unit, an open zone, an approved shop, the switch.

## The save

1. The policy before any lock; then the variant, shared, or whole when this price would start following it, so that two first prices don't both start it, and when the save lists a product with a price or a count, so that no count or delivery passes beside it unseen; the pack, shared; the registration, made or locked; the count's line, when a count is sent; the price; the staff's grants; then the clock (T1, T24).
2. Each version is compared with what's there now. One part refused refuses the whole save, and `param` names it; a role's refusal names nothing, as everywhere.
3. It writes the registration, the count by the ledger's own function (T22), the follow, the price, and the events of each.

| Sent | Availability after |
|---|---|
| a count of 0 | `unavailable`: no request reaches the shop for it, and its price isn't shown |
| a count above 0 | `available` |
| `available` or `unavailable`, in place of a count | that: for a sales clerk, who may not count |
| a price alone | `available`; `unavailable` when the stock says none is there, and the price's `not_current_reason` says so |
| neither | as it was; `unknown` for a new one |

So that a delivery isn't forgotten, units received in M11, or a count above 0 there, put a product marked `unavailable` back to `available`, and a count of 0 there marks it `unavailable`. An archived product's registration is left alone: it only waits to be removed.

## Migration 0106

`app.daily_pack_change` keeps, for a start made by a shop's price, the branch in place of the operator and the reason. The database refuses such a start after a stop. Nothing is rewritten, and the server before this one goes on with it.

## Tests first

- `packages/contracts/src/contract.test.ts`: each new answer's fields, whole; Studio's list without price or count.
- `services/api/src/daily-packs` and `tests/src/db/daily-packs.test.ts`: a start by a branch, its shape, none after a stop, two at once.
- `tests/src/catalog/product-page.test.ts` (new): the page of a product in each state above, for each role; each save; each refusal, with its `param` and nothing written; two people at once on the registration, the price and the count; the same key again; the 24 hours to the second, before and after; a request that reaches the shop after a save, and none after a count of 0.
- The same file: buyers read the first price of a pack nobody followed, and Studio reads who started it (`tests/src/catalog/daily-packs.test.ts` too); units received, and each count, put the product's availability right (`tests/src/stock/pools.test.ts`: not an archived one's).
- `tests/src/studio/shops.test.ts`: Studio's list of a shop's products has neither price nor count.
- The privacy matrix and world: both operations for every role, and Mes produits' price and count for the branch's own staff alone (T9, T20).
