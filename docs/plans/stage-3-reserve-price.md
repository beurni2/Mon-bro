# Stage 3, api slice 6: reserving at a price

`api/st3-reserve-price`, under `docs/plans/stage-3-api.md` section 9 (approved with PR #326), ADR-072 and the contract of `docs/plans/stage-3-contract.md`. Its sources: spec §9, §14, §17, §28; ux §08 (B10 to B12, B22 to B24, M12, M16, M17); T1, T2, T7, T11, T18, T19, T20, T22 to T25, T27, T54, T59, T64, T65, T72; FQ46, FQ47, FQ73, FQ108, FQ110, FQ111, FQ115, FQ117; A01, A05, A08, A10.

A buyer reserves at a shop's price of the day, or at the private answer a shop gave them. `previewReservation` and `createReservation` take the two sources beside an offer; everything after is the reservation Stage 2 built.

## 1. What it does

- **At a price of the day,** anyone signed in, as everyone reads it (T19). A shop outside Mes zones needs its own zone accepted in the command, for this reservation alone (T18).
- **At a private answer,** its buyer alone. Anyone else, the shop that gave it included, gets what a missing answer gets (T7, T11). Its zone is one the buyer asked in.
- **The pack itself, new, at the price of one,** without a fee: 1 to 5 units, one reservation held for a buyer, a branch and a pack (FQ108, FQ115), and five held in all at such prices, across every shop (FQ117). A shop answers a request before its offer can be reserved; nobody answers here first, so without a bound one account could hold the units of every shop and empty the comparison.
- **At most 60 reviews and reservations at a price in 10 minutes** for an account. Too few units say how many are left, which nothing should be able to keep asking.
- **Then the same reservation:** the deadline (FQ47), the units, the purchase, the code, the counter, the receipt, the review, a case. It has no request, so none is touched, and its receipt says nothing of a warranty, since the shop stated none either way.
- **`reservable`** is now true on a price and on an answer when its shop has a unit free (FQ111): in the comparison and in what a buyer asked for. A shop's page shows the price without it, and without the version reserving takes (`StorefrontPrice`): from there, the app opens the pack's comparison.

## 2. The files

- `services/api/src/price-reservations.ts`: the two new sources, reviewed and reserved.
- `services/api/src/reservation-making.ts`: what any reservation writes, out of `reservations.ts`, so an offer and a price can't differ in it.
- `services/api/src/reservations.ts` keeps an offer's own checks, and gives each source its way. The cancellation, the handover (`purchases.ts`), a case (`support-cases.ts`, `studio-support.ts`) and a lapse (`reservation-holds.ts`) lock and move a request only when there is one.
- `0052_reservation_sources.sql`: the source, with its id and version. `offer` is the default, so the API still running while it applies keeps working (T59), and no row is rewritten. The database holds each source to its own fields, at its current version and terms, within its 24 hours, and keeps the five units and the one held.

## 3. What refuses it, in the contract's order

1. A price that isn't there, or an answer that isn't the caller's: `NOT_FOUND`.
2. A price that no longer counts or an answer that no longer holds, whatever version is named, or an older version: `PRICE_STALE`, with no reason told, so naming versions says nothing about a price that isn't shown. A version not reached: `INVALID_REQUEST`. The first covers the 24 hours, a shop that took it down, paused the product or was suspended, a switch turned off, and a pack no longer followed: nothing new starts (FQ46).
3. At the current version, another variant or total, a branch named, a sixth unit, a zone not accepted: `INVALID_REQUEST` naming it.
4. One held there already: `STATE_CONFLICT`. Five held already at such prices: `RESERVATION_LIMIT`, a new code, because the buyer does something else about it: collect one or cancel one.
5. Too few units, or a line the branch doesn't count: `STOCK_CONFLICT` with what's free.

Whether a price counts, and whether a shop still stands behind an answer, stay the authorization module's to say (`authz/prices.ts`, `authz/eligibility.ts`; T6).

**An answer is the shop's last word:** one it gave to a buyer's earlier question no longer holds once it answered a later one about the same pack, as that buyer's reads already say (slice 5).

## 4. Locks

T24's order, unchanged: first the account, so one buyer's reservations follow one another; the answer, shared; the pack, shared (one merged while this waited answers `PRICE_STALE`: locking the one kept as well could cross a merge's own order); the followed pack, shared; the registration, shared; the line; the day's price, shared. Then the clock, the policy again, the line's lapsed units released, the checks. So a new confirmation, a pause, a pack stopped, an answer given again and another buyer after the same unit each come wholly before or after.

## 5. Tests first

- `tests/src/counter/price-reservations.test.ts`, on a fake clock, each path for both sources: the terms kept; each refusal in its order; the 24th hour between the review and the reservation; everything that stops a shop; the cancellation, the lapse, the counter, a case's hold, a stock exception; the last unit between a price and an offer, both ways round; one buyer twice at once; a price changing as it's reserved. A01 with an account made in between. An answer named by another buyer, by its shop and by a rival; one overtaken by a later one; one for a pack merged since.
- `tests/src/db/reservation-sources.test.ts`: what the table refuses, and the commit without a request.
- Stage 2's own tests of reservations, purchases, cases and offers, unchanged but for the field `source`.
- **The privacy matrix:** both commands for every role, at the price that counts, at two as fresh that no buyer may read (a suspended branch's, a merchant's not permitted), at an answer, at one whose shop no longer stands behind it, at one ended, and at missing ones. Planted: a reservation at a price of the day that has expired since, in its buyer's reads and its counter's. An amount is allowed in what's reserved at it, and nowhere new.

## 6. Going out, and going back

- It needs the contract's part 3 (`api/st3-contract-reserve`) and the app's readers of it (PR 335) on `main` first.
- The migration changes the reservation's table in one transaction. A shop confirming a price at that moment can make it give up: nothing is changed then, and it's run again.
- While the instances change over, an old one can't read a reservation made at a price by a new one. Until the app's own slice nobody can make one (B22), and after it `daily_prices` opens anywhere new only once every instance is new.
- Once a reservation exists at a price, the API can't go back to a version before this slice: that one reads every reservation's request. `daily_prices` turned off is the way to stop new ones; those made stay, to collect.
- A price's review names the branch as an offer's does (`BranchRef`), so any account signed in reads the ids of a branch whose price it can read. An id grants nothing (T7), and one shape keeps one reservation.
