# Stage 3, api slice 10: Studio's checks of the day's prices

`api/st3-price-checks`, under `docs/plans/stage-3-api.md` section 12 (approved with PR #326) and the contract of `docs/plans/stage-3-contract.md`. Its sources: spec §19, §35 ("independently sampled quotes honored; checked at stated branch"); ux "Consequential actions" (S05); T1, T2, T6, T7, T9, T24, T45, T46, T54, T55, T59, T72; FQ118 to FQ121; ADR-071.

It builds the contract's `listStudioPriceChecks`, `getStudioPriceCheck` and `recordStudioPriceCheck` (`services/api/src/price-checks.ts`), the worker's daily draw (`services/api/src/price-check-jobs.ts`), and what a shop reads of a price taken down (`withdrawal`, in `listBranchPrices`). With it, every operation the contract declares is served.

## 1. The draw (FQ118's default)

- **Once a day, at ten in Ouagadougou,** when many shops should have confirmed the morning's prices: for each open locality, up to five of the prices that count then, by the one rule (`app.prices_counted`), so never one buyers can't read. FQ118 names no hour: ten is this slice's choice, one constant (`DRAW_HOUR`).
- **At random, one a shop.** Each price takes a turn at random; a shop keeps its first, and the locality its first five. Nobody picks a shop, and whoever opens the page reads the same list.
- **What's drawn is a version,** what the shop had said then, for good. The shop may say something else a minute later: the check stays on what was drawn.
- **A price leaves the day's list at the end of its 24 hours,** unchecked, uncounted and never late. One the shop has confirmed again since at the same amount has new hours, so its check stays for a day after the draw: a shop that confirms each day at half past ten would otherwise be drawn with half an hour left, and never be checked. Once off the list, its page still opens, since a visit made before can be recorded.
- **One job,** `price_checks.draw`, made by the worker at its start and every hour, due again the next day. A worker stopped at ten draws once it's back; a second run the same day draws nothing more. Its log line says « drawn », « nothing » or « early », never a shop.

## 2. The table (`0056_price_checks.sql`)

- **`app.price_check`**, one row for a price drawn: its locality, day and place (1 to 5), its branch, the price and its version, when; then the result, whole and once: what was found, the note, who and in which request, when, and the version it took down. The database holds five a day for a locality and one a shop, takes only a price that shop had in stock and within its 24 hours and that no check had taken down, and never changes what was drawn. Studio's trail (`app.audit_event`) takes each result too, as it does every change an operator makes: `price_check.record`, with the note as its reason when there's one.
- **A price taken down** is its next version, with the shop's amount, availability and time of confirmation as they were (T2): `withdrawn_version` names it, the database takes it only word for word as the version before and within its 24 hours, and the one rule reads « withdrawn » while it's the last thing said of that price. So nothing has to be undone: the shop's next word is another version. No column is added to the price, and the API before this one, still running during a deploy, reads and writes prices as it did.
- **`app.price_lines`** gains that word, after `unavailable` and before `no_free_unit`, as the contract orders them. The database refuses a reservation at a version taken down too (`app.refuse_withdrawn_price`).

## 3. The result

- **Three** (FQ119): honoured; another amount asked; the product not there. A shop found closed gets none.
- **Kept on what was drawn,** whatever the shop said since and however late, or a price corrected after the visit would leave the figure.
- **Not honoured, and still the shop's price:** the same command takes it down (FQ120). It's still the shop's while its last word is the amount drawn, confirmed again or not, within its 24 hours. One buyers don't read just now for another reason is taken down too (no free unit; the product marked out of stock in Mes produits; the pack stopped; the shop's prices hidden), or it would come back as it was when that ends. `current` says it's still the shop's, so it's true exactly when a result that isn't honoured would take the price down; the contract's sentences on it say so.
- **What follows:** buyers stop reading it at once; the shop reads why, on its line and in the count of prices to confirm, and may confirm again at once; the reservations made keep their price (T72); an event, with ids alone, for Stage 5's push to the shop (T46). Nothing else: a restriction stays a decision of the shop's file.
- **However late the visit is recorded,** a price confirmed at that amount since is taken down: the shop confirms again at once if it's right. The list, which a check leaves after a day at most, keeps that rare.
- **Never to the shop:** the note, the operator, or that a check was made when the price was honoured.
- **Who** (FQ121): an administrator records; support reads; finance neither.
- **The figure** counts the results of the last 30 days, of every locality.

## 4. Locks (ADR-071, T24)

The check, then the price, which every confirmation and every reservation at it takes last. `docs/INVARIANTS.md` T24 names the check, after a buyer's price alert. So two administrators at once give one result; a shop confirming before the result keeps its new price, and one after it is told its list is out of date; a buyer reserving behind it reads that the price isn't current any more. The draw locks no price.

## 5. Tests

- `tests/src/studio/price-checks.test.ts`: the draw, its hour and what it leaves out; the lists, their order and their end; each result, at the shop's, the buyers' and a reservation's; what was said since; the same request again; the three races.
- `tests/src/db/price-checks.test.ts`: what the database refuses, whoever writes.
- The privacy matrix plays the three operations for every role, with a price taken down whose shop reads when and why, and never the note or who; and another that only its check keeps from every read of a buyer's.

## 6. Risks

- **Five checks a week are few.** The figure moves by a whole check until there are many; the pilot reads it over 30 days.
- **The figure is nearer a share of shops than of prices.** A shop has one price drawn a day at most, so a lone price is drawn far more often than one of fifty; with five shops or fewer in a locality, each shop is drawn every day.
- **A shop that changes its price between the draw and the visit** leaves a check on what it had said: recorded, it counts, and takes nothing down.
- **An alert says nothing when a price taken down comes back at the same amount** (`docs/plans/stage-3-alerts.md` section 2), as when a shop had said « indisponible »: Stage 5's push decides.
- **A check drawn at ten is seen in the opening hours,** which nothing compares with the shop's: its page shows them.
- **Spec §39's `price_sample_checked`** isn't written: the analytics come later, and the checks' own rows can feed it.
