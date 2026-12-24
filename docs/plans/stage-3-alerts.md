# Stage 3, api slice 7: Mes alertes

`api/st3-alerts`, under `docs/plans/stage-3-api.md` section 10 (approved with PR #326) and the contract of `docs/plans/stage-3-contract.md`. Its sources: spec §6, §20, §28; ux §15 (B25); T1, T2, T6 to T9, T17 to T19, T24, T46, T54, T55, T64, T66; FQ112, FQ113 on their defaults; ADR-045, ADR-071; A12.

It builds the contract's four operations, `listMyPriceAlerts`, `createPriceAlert`, `updatePriceAlert` and `deletePriceAlert` (`services/api/src/price-alerts.ts`), the worker's matching (`services/api/src/price-alert-jobs.ts`), and Studio's count of the alerts on a followed pack.

## 1. What an alert is

- **One followed pack, a price to wait for, the zones to watch, 30 days.** It holds no unit, asks no shop, and no shop, Studio page, log or event says its target (A12; T8). Studio counts how many are active on a pack, naming none.
- **Its state is decided as it's read** (T1), the first that applies: Studio no longer follows the pack, its 30 days have passed, its buyer paused it, or it's watching.
- **`reached`** is the lowest price that counts now in its zones, at or under the target, on an active alert alone. Once that price ends, it's gone (T2). The rule is the comparison's own (`./authz/prices.ts`), so the alert and the page it opens never disagree.
- **Ten at most** for an account, expired and paused ones included, and one for a pack. The account's lock keeps both true when two are made at once.

## 2. A hit, once

- **`price_alert_hit`** is one alert and one amount of one shop's price. The same amount confirmed again the next day is the same hit; another amount at or under the target is a new one, and so is the first amount when the shop comes back to it after another (`amount_version`).
- **The worker makes them,** by three kinds of job (spec §31: a fresh price, a changed alert, a stock change). `branch_prices.match` is queued once by each confirmation, and by a product of the shop registered, resumed or available again, for the shop: the alerts its prices reach. `price_alert.match` is queued by an alert made or changed, for that alert: the prices there already. `stock_move.match` is queued by a movement that brings free units back to a line sold out, for that line's price, when the pack is followed. Each reads after its own command was kept, so a price confirmed at the instant an alert is made is found by one job or the other, and written once. No shop's command waits for the matching, and a confirmation's time says nothing of who watches.
- **Each job locks the alerts first, then reads the clock, then the targets, the zones and the prices together,** so a hit never joins an alert's new target with its old zones, nor a price ended while it waited.
- **Five rarer cases, all Studio's, aren't looked for when they happen:** a restriction lifted, Le Prix du Jour switched on again, a zone opened again, a pack followed again, two packs merged. The page shows such a price at once; its hit is found at that shop's next confirmation or the alert's next change. Stage 5, which sends from these rows, decides whether that's soon enough.
- **Nothing is sent.** Stage 5's notifications will start from these rows, and will check the price again before sending (spec §6). A buyer with an alert on each of two packs merged since has two hits for one price: the sender says it once (T46).

## 3. The tables (`0053_price_alerts.sql`)

| Table | Holds |
|---|---|
| `price_alert` | An alert: its buyer, its pack, its target, whether it's paused, when it ends, its version |
| `price_alert_zone` | The zones it watches |
| `price_alert_hit` | Each amount that reached it, and when it was found |

- Deleting an alert deletes its zones and its hits. What's left is its command's receipt, which only its buyer's own retry reads (T54), as for a budget, and done jobs, which name its id alone.
- **A pack Studio merged** reads as the one kept (`app.variant_now`). A buyer who had an alert on each keeps both, since each has its own target, until they delete one; no third can be made.

## 4. Choices made here

- **Changing one names its version** (`If-Match`), so two phones don't undo each other. Each change is one more version.
- **Renewing and pausing in one request:** each field does what it says, so it starts 30 new days and stays paused.
- **Renewing, or watching again, a pack no longer followed** is `NOT_FOLLOWED`; its target and zones can still be changed, since Studio may follow it again.
- **A zone that closed since** stays on the alert, and finds nothing until it opens. Naming a closed one is `ZONE_NOT_ACTIVE`.

## 5. Locks (ADR-071)

The account, which counts its alerts; the geography's, shared, when zones are named, so none closes meanwhile; then the alert, which T24 now names between a price answer and a catalog proposal. A matching job locks the alerts it may write to, shared (`FOR KEY SHARE`), in the order of their ids; a change or a deletion of one waits for it, and it for them. A movement's job is that movement's own, so no two commands ever wait on the same one.

## 6. Tests

- `tests/src/requests/price-alerts.test.ts`: an alert's whole life through the API, on a fake clock where time decides (its 30 days, a price's 24 hours); each job, by its handler and through the worker's own loop; the races on real connections (two made at once for one pack, a price confirmed as an alert is made, a change and a deletion as its prices are matched).
- `tests/src/db/price-alerts.test.ts`: what the database refuses, whoever writes.
- The privacy matrix plays the four operations for every role. The scanner's planted values are each buyer's targets, readable by that buyer alone, in their alerts alone.
