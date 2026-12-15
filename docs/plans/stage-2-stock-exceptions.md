# Stage 2, slice 5, part 2: a branch's physical exceptions (`api/st2-stock-exceptions`)

The api lane's slice 5, part 2 (`docs/plans/stage-2-api.md` section 8; `docs/plans/stage-2-reservations.md` section 1). Sources: spec §9 ("Physical exceptions": "record a discrepancy. Pause affected new allocations, count remaining stock and involve operations for existing promises. Avoid negative available quantities or silent cancellation. Snapshot the affected customers, organize fulfillment or refund under the accepted terms, and retain the correction trail"), §14; ux M11, B22, B23, M12; A05; T1, T22, T23, T24, T54, T59. The contract's `Reservation.stock_exception` and `BranchDashboard.stock_exceptions` were declared in part 3 (PR #95); part 1 (PR #164) answers the flag always false.

## 1. What changes

Until now a count or a discrepancy could take free stock only: past it, STOCK_CONFLICT, and the branch couldn't record that units promised to a buyer are broken or gone. Part 2 records it, keeps every promise, and stops new ones until the line is whole again.

- **A line's `uncovered` units** (`app.branch_stock.uncovered`): units reservations (and from Stage 4, pools) hold that the branch doesn't have. `on_hand` stays the physical count (the contract's "Physical units in the branch"); the ledger's identity becomes `on_hand + uncovered = free + reserved + pooled`. Free stock is zero whenever a unit is uncovered (`uncovered = 0 OR free = 0`), so the line has nothing for a new reservation or a new Plan d'offre: spec §9's "pause affected new allocations", by the ledger itself, at every read and under every lock. No promise is cancelled: the reservations stay reserved, can still be collected or cancelled (`stock_exception` on each), and operations follow up (Studio's list, slice 8).
- **What makes units uncovered:** a discrepancy past free stock (free stock first, then the promised units, up to the units on hand: a branch can't lose more than it has), or a count that finds fewer units than the line's promises (on hand becomes the count; free stock zero; the promises it didn't find uncovered).
- **What covers them again, first, before free stock rises:** a receipt (units arriving cover the missing ones), a merge's units arriving on the target's line, a count that finds enough, and a release of one of the line's reservations (cancelled, lapsed, or resolved by a case in slice 8): its units were never there, so they cover nothing and free stock doesn't rise by them ("its release and the pending discrepancy move together"). A handover (slice 6) takes a physical unit on hand: the database refuses one the line doesn't have.
- **The exception** (`app.stock_exception`): opened by the movement that takes a line's uncovered units above zero, closed by the one that brings them back to zero; it names the movement of each, and snapshots the reservations of the line then reserved (`app.stock_exception_reservation`): "snapshot the affected customers", for Studio's list and slice 8's cases. While it's open, no reservation can join the line, so the snapshot stays every reservation of the line still reserved.
- **A shelf sale** stays from free stock only (spec §9: "release only unpromised pool stock before posting an external sale"): STOCK_CONFLICT with the free stock, zero while units are uncovered.

## 2. Migration 0028 (`db/migrations/0028_stock_exceptions.sql`), expansion only (T59)

- `app.branch_stock.uncovered` (default 0, never negative); the identity check `branch_stock_check` replaced by `branch_stock_counted` (`on_hand + uncovered = free + reserved + pooled`) and `branch_stock_uncovered_first` (`uncovered = 0 OR free = 0`). Each generated name dropped is checked first to be the check 0011 made (0027's pattern).
- `app.stock_move.uncovered_delta` and `uncovered_after` (default 0), the identities `stock_move_check` and `stock_move_check1` replaced the same way, `uncovered_after = 0 OR free_after = 0`, and each reason's shape: a receipt and a merge's `merge_in` cover first (`uncovered_delta <= 0`, free never falls); a shelf sale moves free stock alone; a discrepancy takes free stock, then uncovers (`uncovered_delta >= 0`, free never rises); a merge's `merge_out` leaves nothing uncovered; a reserve uncovers nothing; a release covers first (`stock_move_release_shape`: nothing on hand, its reserved units back, as free stock or as uncovered units covered).
- 0011's and 0018's ledger functions again, with `uncovered`: a line starts empty (`app.new_branch_stock`), moves only by the movement written for its next version (`app.keep_branch_stock`); a merge's units cancel out at each branch, counted as `free_delta - uncovered_delta` (`app.check_merge_moves`).
- `app.stock_exception` and `app.stock_exception_reservation`, and a constraint trigger at commit (`app.check_stock_exception`, on every movement and exception written): a line has an open exception exactly while it has uncovered units; the open one names every reservation of its line stored reserved; an exception opens on a movement that took the line from none uncovered and closes on one that took it back to none, on its line, after it opened. Closed once; never deleted; RLS on.

## 3. The API

- `services/api/src/stock-ledger.ts`: `Counts` gains `uncovered`; `move` writes it, opens the line's exception (with its snapshot) or closes it; `covered(line, units)` gives a receipt's, a merge's and a release's split (cover first, then free).
- `services/api/src/stock.ts` `deltaOf`: a count and a discrepancy past free stock uncover the rest; a discrepancy past on hand STOCK_CONFLICT with the units on hand; a receipt covers first. `listBranchStock` reads `uncovered` at the read (T1), with what lapsed reservations will release covering first.
- `services/api/src/reservation-holds.ts`: `endHold` covers first; `lapsedUnits`' readers take the line at the read through one helper (free, reserved and uncovered as the releases will leave them), in `stock.ts`, `offer-states.ts`, `reservations.ts` and `studio-merge.ts`.
- `services/api/src/reservations.ts`: `stock_exception` on `getReservation`, `listMyReservations` and `listBranchReservations`: the reservation reads reserved and its line has units uncovered at the read; never on a cancelled or expired one. `createReservation` and `previewReservation` already answer STOCK_CONFLICT with zero available, free stock being zero.
- `services/api/src/studio-merge.ts`: a merge's `merge_in` covers the target's uncovered units first.

## 4. The contract (additions only; the app lane told before the PR opens)

- `StockCounts.uncovered` (optional, given while above zero) and its identity; `StockMovement.uncovered_delta` (optional, given when not zero); the reasons' and `recordStockMovement`'s texts (STOCK_CONFLICT for a shelf sale past free stock, or a discrepancy past on hand); `StockMovementCreate`'s Stage 1 sentence replaced by the rule above. `openapi.json` regenerated. Whitelists (T9): `branch`'s StockCounts and StockMovement gain the two fields, and the leak scanner's copy.

## 5. The rules, tested first

- `tests/src/db/reservations.test.ts`, "a line's uncovered units (0028)" and "a line's exception (0028)": the identity and `uncovered = 0 OR free = 0` refused when broken, never negative, the line moved by exactly its movement; each reason's shape (a receipt uncovering or taking free stock down, a shelf sale moving uncovered units, a discrepancy covering or giving free stock, a release moving units on hand or uncovering); units uncovered with no exception, an exception missing the line's reserved reservation, naming another line's, opened at another time or on a movement that uncovered nothing, on a line with nothing uncovered, a second open one: each refused; left open once covered, closed on the wrong movement or at the wrong time, closed twice, reopened, deleted, its snapshot changed or deleted, either truncated: each refused.
- `tests/src/counter/reservations.test.ts`, "spec §9's physical exceptions" (real routes): a discrepancy past free stock uncovers the rest, keeps the reservation reserved and flagged for its buyer (`getReservation`, `listMyReservations`) and at the counter (`listBranchReservations`), its exception naming it; the other buyer's `previewReservation` and `createReservation` STOCK_CONFLICT with zero available, a shelf sale with zero, a discrepancy past on hand with zero; a receipt covers first, then free, closing the exception, and the line takes reservations again; a cancellation covers first, closing the exception for every reservation of the line; a lapse covers first at every read with the worker stopped, then once by the job's release; a count that finds fewer than the promises, then one that finds enough.
- `tests/src/stock/merges.test.ts`: a merge covers the target line's uncovered units first with the units it brings.
- The race on real connections (T24): a discrepancy against a reservation of the line's last free unit, the line held: either the reservation lands and the discrepancy uncovers both units, or the discrepancy lands and the reservation finds nothing (STOCK_CONFLICT, zero); the exception names exactly the reservations then reserved.

## 6. Audiences and the privacy matrix

- No new route and no new audience. `uncovered` and `uncovered_delta` are the branch's own counts, for its staff (`branch`: `StockCounts`, `StockMovement`, in `services/api/src/authz/projections.ts` and the scanner's copy); a buyer reads only `stock_exception` on their own reservation, never the line's counts (T9). They're counts, naming no one. The world doesn't uncover units: its only reserved line is the one its rows reserve, offer and count from, and uncovering it would set its free stock to zero under them; the route tests read the fields in each answer that carries them.

## 7. Readings, flagged in the PR

- **Receipts, merges and releases cover first.** The plan said new reservations pause "until a count settles it"; a receipt of the missing units, or the release of the reservations they were promised to, makes the line whole as surely as a count, and the ledger then counts exactly what's there. A count still settles it at once.
- **Every reservation of the line is flagged,** not just as many as are uncovered: which buyer's unit is missing isn't known until the counter, and the contract's flag holds nothing.
- **No event yet:** Studio's list (slice 8) reads the exceptions; a notification to operations comes with it.

## 8. Reviews

General, privacy and security, and money and concurrency (stock and races), each fresh.
