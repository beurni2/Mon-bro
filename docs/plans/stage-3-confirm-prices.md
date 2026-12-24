# Stage 3, api slice 4a: a shop's prices, confirmed each day

`api/st3-confirm-prices`, under `docs/plans/stage-3-api.md` sections 2 and 6 (approved with PR #326) and the contract of `docs/plans/stage-3-contract.md` section 1. Its sources: spec §6, §26, §31; cat §9.2; ux §08 (M04, M08); T1, T2, T6, T7, T9, T20, T24, T54, T55, T59, T64, T72; FQ35, FQ88, FQ108; ADR-045, ADR-071.

It serves two operations, for staff holding `confirm_prices` at the branch (the owner, a manager, a sales clerk): `listBranchPrices` and `confirmBranchPrices` (`services/api/src/branch-prices.ts`); and two counts other reads already have a place for: `BranchDashboard.prices_to_confirm` and `DailyPackUse.prices`. No buyer sees a price yet: that's slice 4b, which asks the same rule. The contract doesn't change.

## 1. The rule, written once (migration 0050)

Whether a price counts is the database's, as the eligibility predicate is, and only `services/api/src/authz/prices.ts` asks it (T6). Two halves, each answering a word, so the list says why with the very rule the comparison will filter by:

- **`app.prices_shown(branches)`:** for each, `shown`, or the first of the contract's `PricesHiddenReason` that applies: `branch_suspended`, `not_permitted`, `zone_closed`, `prices_off`, `branch_not_published`.
- **`app.price_lines(branches, variants, at)`:** their price lists' lines, each `current`, or the first of `PriceNotCurrentReason` that applies: `product_unavailable`, `never_priced`, `expired`, `unavailable`, `no_free_unit`. A pack has no line where it isn't followed, its latest version is no longer sold new, or the branch has no active, new registration of it.
- **`app.prices_counted(branches, variants, at)`:** the prices of a branch that is `shown`, on a line that's `current`. Anything else, a branch or a pack that isn't there included, doesn't count: the rule fails closed.

Each answers for a set of branches and packs at once, one line included. Asked line by line, 5 000 prices took 6.7 seconds; asked once, about 0.1 (300 branches, 200 packs, half the lines with their stock counted, this session's Postgres), which slice 4b's comparison needs.

`at` is the server's time from the API's time module (T1). The window is `confirmed_at ≤ at < confirmed_at + 24 h`, whatever any job has done (T2). `withdrawn` comes with Studio's checks (slice 10), which add what they write.

**Two rules it needs already exist in the API's code, and move to the database:**

- **A published storefront** (FQ88) becomes `app.branch_published(branch)`; `services/api/src/storefront-facts.ts` reads it, and `services/api/src/authz/decide.ts` judges that one fact (`published`) instead of three dates.
- **A line's free units at a read,** lapsed reservations given back after the uncovered units they cover (spec §9), move by half: what a line's lapsed reservations hold becomes `app.lapsed_units`, written once, which `services/api/src/reservation-holds.ts` asks; the units given back after covering are still worked out in each read that needs them (`stock.ts`, `offer-states.ts`, `reservation-holds.ts`), and in `app.price_lines`. A line no movement has made answers nothing, not zero: the shop's word stands.

Neither changes an answer; the storefront's and the stock's own tests run on them unchanged, but for the unit tests that gave the three dates, whose cases move to the database's.

## 2. The tables

- **`app.retail_quote`:** one row per branch and variant, for good: its id, its version, what the shop last said (`in_stock` at an amount, or `unavailable`), when, on which catalog version (T72), and the version its amount last changed at, so a price confirmed again unchanged isn't news to an alert (slice 7).
- **`app.retail_quote_version`:** each time the shop said something, append-only, with who and which request (spec §26, `quote_history`). It's the record: no audit row beside it, as for a stock movement.
- A foreign key keeps the present row equal to its version, and a check at the commit refuses a version the row never had. Triggers number the versions one after another, the first one in stock, an unavailability at the amount it takes down, and the id, branch and variant.
- A price stays with the variant it was confirmed on. After a merge, the shops moved to the other pack confirm there: nobody confirmed that amount for it (T64). A price already confirmed on the pack kept stays, and its free units are the two lines' together, so a duplicate the shop had counted down to none leaves none free until it counts again, as its list says.
- The outbox takes `price.confirmed`, for a row in stock, with ids and a version alone (T55). Nothing consumes it before alerts.

## 3. `listBranchPrices`

The policy (`branch.capability`, `confirm_prices`): a colleague without it FORBIDDEN, anyone else and a missing branch NOT_FOUND. A page of the lines by title in French order, then id; the cursor is the last line's variant. Each line with its last word, whether it counts, and why not; `hidden_reason` once for the branch. One time for the whole page: when a colleague confirmed one of its prices after the clock was read, the clock and the page are read once more (`services/api/src/authz/prices.ts` `atOneTime`), so a price confirmed as the page is read doesn't read as expired (T1, T2). It sorts by title before it reads the rest of a line.

## 4. `confirmBranchPrices`

One command (T54), in this order:

1. The receipt, by its `Idempotency-Key`. A replay asks the policy again.
2. The policy, before any lock; then one pack sent twice, INVALID_REQUEST naming `prices`.
3. The locks, in ADR-071's order: the variants `FOR SHARE`, the followed packs `FOR SHARE`, the branch's registrations `FOR NO KEY UPDATE`, the prices `FOR UPDATE`, each kind in code-point order.
4. The clock, then the policy again.
5. `hidden_reason`: any, STATE_CONFLICT, and nothing is written.
6. Each row on its own, in the order sent: `not_followed`, `not_registered`, `version_conflict`, or confirmed at a new version. Every row has the same `confirmed_at`. A statement for each table, whatever the rows' number, since a buyer reserving one of these products waits for the registration meanwhile.

**The registration is locked whole, not shared** as `docs/plans/stage-3-api.md` section 6 had it. A first price has no row to lock, so two people pricing the same pack would meet only at the insert, after the clock was read. Locked whole, the second waits before its clock is read (T1), and finds the first one's price. The order is unchanged.

A pack that isn't there, that Studio never followed or that it stopped following answer alike, `not_followed`. Confirming is allowed while Mes produits says the product is out of stock, or with no free unit: `price.current` says buyers don't see it.

## 5. The two counts

- **`prices_to_confirm`** (M04): with `confirm_prices`, and only while the branch's prices are shown, the lines whose standing is `expired` and that were last in stock. A pack never priced isn't counted.
- **`DailyPackUse.prices`** (S02): the prices of the pack that count now. A stop, an archive or a merge shows it and doesn't compare it.

## 6. Tests first

- `tests/src/authz/prices.test.ts`: the rule on each term alone, in the contract's order; 24 hours less a microsecond, then 24 hours (T2); a line never counted, at zero free, and with a lapsed reservation to give back; a branch, a pack or a price that isn't there.
- `tests/src/db/prices.test.ts`: what the tables refuse whatever the API sends; `app.branch_published` on each status and to the microsecond; a merchant with no verification.
- `tests/src/pro/branch-prices.test.ts`, through the API on Postgres: A06's first half on a fake clock (confirmed at 09:00, counted at 08:59:59 the next day, not at 09:00); an unchanged amount confirmed again; each refusal beside a confirmed row; each reason a line isn't seen, and each a branch's prices are hidden; the same key again, and with another body; the pages; the dashboard's count; a cashier, another branch's clerk, a competitor, a revoked grant.
- The races on real connections: two people confirming the same line, and pricing it for the first time; a confirmation against a stop, an archive, a merge, and a registration paused, each first in turn.
- The privacy matrix: both routes for every role, with expired amounts and one that counts planted, each for its branch's staff alone. A price is public only while it counts, and slice 4b's reads aren't there yet, so no other route may carry it.
- The storefront's, stock's and reservations' suites, for the two rules that moved.
- The migration adds two tables and changes no row; run by hand on a database that already has 0049's data, as the deploy runs it (T59).

## 7. On dev

Le Prix du Jour's switch is off everywhere until Studio opens it, so a shop reads its list with `prices_off`. The founder follows a pack and opens the switch in Studio when the app lane's M08 is there to try. `ops seed` confirms the sample shops' prices from slice 4b, where a comparison needs several.
