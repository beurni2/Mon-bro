# Stage 2, slice 6: the handover, purchases, reviews and Espace Pro's counts (`api/st2-handover`)

The api lane's slice 6 (`docs/plans/stage-2-api.md` section 9). Sources: spec §4 (a request fulfilled at the handover), §9 (the stock a handover takes), §14 ("Reservations and pickup"; "Throttle attempts"), §20 (reviews), §28 (`POST /v1/purchases/{id}/redeem`); ux B23, B24, M04, M16, M17; A10; T1, T7, T8, T13, T20, T22, T23, T24, T25, T46, T54, T59; FQ35, FQ44, FQ46, FQ48, FQ70. Its ten operations were declared in the contract's part 3 (PR #95) and are planned in `services/api/src/routes.ts`.

## 1. Two parts

Slice 5 took two PRs; slice 6 takes two as well, each a PR's worth and each complete on its own:

- **Part 1, the handover** (`api/st2-handover`, this plan's sections 2 to 7): migration 0029 and five operations: `redeemPurchase`, `listBranchPurchases`, `getBranchPurchase`, `getPurchase`, `listMyPurchases`. A10 and T25.
- **Part 2, reviews and M04's counts** (`api/st2-reviews`, section 8): a migration of its own and five operations: `createReview`, `listBranchReviews`, `respondToReview`, `reportReview`, `getBranchDashboard`. Until it merges, those five still answer as planned routes do, and `Purchase.reviewable` reads true once a purchase is handed over (its contract's meaning), with no route to review it on `dev` yet; the app lane is told.

## 2. Migration 0029 (`db/migrations/0029_handover.sql`), expansion only (T59)

- **`app.redemption`**, the handover and its receipt, one per purchase: the purchase and its reservation (each unique), the branch, the staff grant that confirmed it and that grant's role then (`owner` or `cashier`, the contract's `handed_over_by`), what was collected at the counter, through the partner (0 in Stage 2) and what remains (0 in Stage 2: the counter collects the whole balance, ux B24), the shop's receipt number (required when money was collected), the request that made it, and the handover's time. Never updated, deleted or truncated. The product, quantity, branch and total come from the reservation, which keeps its terms (T72), so the receipt can't drift from them.
- **The purchase's state is read, never stored** (`app.purchase` keeps its row as made, 0027's `purchase_kept`): collected once it has a redemption; cancelled once its reservation is cancelled, expired or resolved, or reads past its deadline with no case holding it (T1); ready otherwise. A case's hold is the reservation's `on_hold` (slice 8 sets it).
- **The reservation ends `collected`** at the handover (0027 already allows the state): `ended_at` the handover's time, its code void. 0027's commit check (`app.check_reservation_whole`) is replaced to say so: a reservation is collected exactly when it has its handover movement and its redemption, and then has no release and no current code.
- **The ledger's `handover` reason** (`app.stock_move`): the reservation's units leave the shelf (`on_hand_delta = reserved_delta < 0`, free, pooled and uncovered unchanged), once per reservation (0027's `stock_move_once_per_reservation`), naming the reservation and recorded by the staff member at the counter (`source` `branch`, with the grant), so M11's history names who handed it over as it names who counted. 0027's `stock_move_reservation_source` and `app.check_reservation_move` are replaced: a movement names a reservation exactly when it is a reserve, a release or a handover; a reserve or a release is the reservation's (`source` `reservation`, its buyer's), a handover the branch's. A line with too few units on hand for the handover refuses it (the database's `on_hand_after >= 0`, and the command first: section 3).
- **`app.held_when`** (0028) is replaced: a reservation's hold on its line ends at its release or its handover, so an exception opened after a handover doesn't name it.
- **The request becomes `fulfilled`** (spec §4: "fulfilled after redemption"), its hold cleared; `renewIntent` already reopens a fulfilled one, on the buyer's explicit action with fresh dates (spec §4).
- **`app.pickup_attempt`**, the attempts' audit and the per-purchase throttle: the purchase, the branch, the staff account, the request and the time of each attempt at the handover that reached the purchase. Never the code. Never updated, deleted or truncated; RLS on.
- **`app.read_limit`'s scope `pickup_attempts`**: a staff account's attempts across its sessions (`./read-limits.ts`).
- **Events, ids only (T46):** `purchase.redeemed` (the purchase, its reservation, its branch and its request), for the push slice (Stage 5). Never the code or the reference (T13).

## 3. The API (`services/api/src/purchases.ts`)

- **`redeemPurchase`** ("Confirmer la remise"; M17; T25; A10), in the contract's order:
    1. The caller holds `confirm_pickups` at the branch named in the body (the owner or a cashier; FQ35's default gives a manager none): else FORBIDDEN, before the purchase is looked up; to anyone not on its staff, the branch doesn't exist (NOT_FOUND, T7).
    2. A key with a committed receipt replays it, never limited. Otherwise the turns, each in a short transaction of its own before the command's (the limit rule promised to the app lane, `./read-limits.ts`'s header): the staff account's (`pickup_attempts`: 30 in 15 minutes), then the purchase's: the purchase not at that branch answers NOT_FOUND; at it, the purchase's row locked, its attempts in the last 15 minutes counted (at most 5), the attempt recorded. Past either, RATE_LIMITED with the seconds left, nothing else written. So a wrong code's attempt stays counted though the command records nothing.
    3. The command, in T24's order (ADR-042): the purchase found without a lock, then the request `FOR NO KEY UPDATE`, the variant `FOR SHARE`, the line `FOR UPDATE`, the reservation `FOR NO KEY UPDATE`, the purchase `FOR NO KEY UPDATE`, its current credential `FOR UPDATE`; the policy again and the clock after the locks (T1). A purchase handed over or cancelled, STATE_CONFLICT; one a case holds, PURCHASE_ON_HOLD; one past its deadline, STATE_CONFLICT; an `expected_balance_xof` other than the amount to collect, BALANCE_CHANGED; money due and no `counter_receipt_reference`, INVALID_REQUEST naming it; a line with fewer units on hand than the reservation, STATE_CONFLICT (section 7); then the code against the current credential's digest (`pickup-codes.ts` `pickupCodeMatches`): a wrong or replaced one, PICKUP_CODE_REFUSED, the same answer for each. Nothing is written on any of these.
    4. Then, in one transaction: the line's lapsed holds released (`releaseLapsed`), the handover movement, the reservation collected, its code void, the redemption, the request fulfilled, `purchase.redeemed`; the answer, `BranchPurchase` with its receipt and `handed_over_by`, kept as the command's receipt (T54): a repeat with the key answers it, at any later time, whatever has happened since.
    - **The code is never kept:** the request's record for retries digests the body with the code replaced by its keyed digest (`pickup-codes.ts` `redemptionDigest`, `PICKUP_KEY`'s digest subkey under its own label, bound to the purchase), as the contract's `Redemption` says. Nothing logs the body (`app.ts`'s serializers).
    - **A reissue racing a redemption:** both lock the reservation (ADR-042's order), so whichever holds it first decides, and the redemption checks the code current under its lock.
    - **A timeout at the counter** leaves nothing half done: the command commits whole or not at all, and the app reads the purchase again before showing any action (spec §14); its key's replay answers the receipt.
- **`getBranchPurchase`** (M17) and **`listBranchPurchases`** (M16), for staff with `confirm_pickups` there (`mayConfirm`, as M12's): the state as of the read (T1), `on_hold`, the amount to collect (the total while ready, else 0), the deadline, the receipt once handed over, `handed_over_by` for audit. M16's views (`ready`: ready and not held; `on_hold`; `collected`; `cancelled`), its `reference` filter (another branch's reference lists nothing), and its order: ready first, the nearest deadline first, then the others, the newest first; then id, paged as M12 is (the cursor names the last purchase shown, read at its place now). Never a code, the buyer's name or phone, or the request (T8, T13; FQ48). Another branch's purchase, NOT_FOUND (T7).
- **`getPurchase`** (B23, B24) and **`listMyPurchases`** (Mes achats), for the buyer alone (`reservation.own`; anyone else NOT_FOUND): the same facts, the receipt without `handed_over_by` (never on the buyer's receipt), `reviewable` (collected, and not yet reviewed: part 2 adds the review).
- **FQ46's default:** a reservation made before its branch's suspension can still be handed over until its deadline: the handover asks the staff's capability, never the branch's standing.

## 4. The contract

- `StockMovementReason` gains `handover`, and `StockMovement.recorded_by.source` says a handover is the branch's, with its grant. **The app lane's M11 must take the new reason before this merges** (its guards check the reasons it knows): told before the PR opens, the merge held until its PR merges, as part 2 of slice 5 was held for PR #166.
- `redeemPurchase`'s description: attempts throttled per purchase and per staff account, across its sessions (the contract said "per session").
- No other shape changes: the five operations answer the schemas declared in part 3.

## 5. The rules, tested first (`tests/src/counter/purchases.test.ts`, `tests/src/db/handover.test.ts`)

- T25 and A10: only `confirm_pickups` at the purchase's branch redeems (owner and cashier yes; manager, clerk and stock staff FORBIDDEN; another merchant's staff and a buyer NOT_FOUND); each refusal in the contract's order, with nothing written (the ledger, the reservation, the credential, the request and the receipts read unchanged); a repeat with the key answers the receipt, after the reservation's deadline too; another key, STATE_CONFLICT; a wrong code and a replaced code answer alike.
- The throttle: the sixth attempt at one purchase within 15 minutes RATE_LIMITED, with `retry_after_seconds`, wrong codes counted; the 31st by one account across purchases; a replay never limited; each attempt audited (`app.pickup_attempt`), never the code.
- The handover's transaction: on hand and reserved down by the quantity, free unchanged, a `handover` movement naming the reservation and the cashier's grant; the reservation collected, its code void (`getPickupCode` STATE_CONFLICT after); the request fulfilled; `purchase.redeemed` with ids only; the buyer's `getPurchase` shows the receipt without `handed_over_by`.
- The deadline (fake clock): ready until it, STATE_CONFLICT at it (half-open, T1), whatever the release has done; the line's other lapsed holds released by the handover.
- BALANCE_CHANGED on any other expected amount; INVALID_REQUEST naming `counter_receipt_reference` when it's missing.
- A line with an open stock exception (slice 5's part 2): a handover the shelf holds goes ahead, leaving the uncovered units uncovered; one it doesn't hold, STATE_CONFLICT.
- Races on real connections: two redemptions of one purchase with two keys (one receipt, one STATE_CONFLICT); a redemption and a cancellation; a redemption and a reissue (the redemption that holds the reservation decides with the code current then).
- The database (`tests/src/db/handover.test.ts`): a collected reservation without its movement or redemption refused at commit; a redemption never changed; a handover movement's shape; `app.held_when` with a handover; a pickup attempt never changed.

## 6. Audiences and the privacy matrix

- `BranchPurchase` and `BranchPurchasePage` go to the `branch` audience, `Purchase` and `PurchasePage` to `self`: their whitelists in `services/api/src/authz/projections.ts` and the scanner's copy (T9). No code, no buyer, no phone, no request.
- The matrix: the five routes for `buyer.owner`, `buyer.other`, the branch's owner, cashier, manager and stock staff, `seller.competing_branch` and a guest, with a purchase ready, one handed over and one cancelled; the code planted as a sentinel, so no answer carries it; a redemption by each role (the cashier's succeeding once).

## 7. Readings, flagged in the PR

- **A handover the ledger doesn't hold** (a line with fewer units on hand than the reservation, after a count or a discrepancy): refused (STATE_CONFLICT), nothing handed over that the ledger doesn't have; the branch records the units first (a receipt or a count, with `adjust_stock`). Spec §9 says the promises stay until fulfilled or resolved, and a handover is a physical unit leaving the shelf (T22).
- **Throttle numbers:** 5 attempts per purchase in 15 minutes, 30 per staff account. Spec §14 says only "throttle attempts"; with a 24-hour hold, 5 in 15 minutes leaves a guessed six-digit code about 1 chance in 2 000 a day.
- No new FQ unless the reviews raise one; the coordinator gives the number.

## 8. Part 2, reviews and M04's counts (`api/st2-reviews`), planned after part 1 merges

- `createReview` (spec §20; B24): the purchase's buyer, once handed over, one per purchase, five ratings apart and an optional text; public at once as FQ44 says, without the buyer's name.
- `listBranchReviews`, `respondToReview`, `reportReview`: the owner or a manager with `manage_branches` (FQ70): every review with its response; one response, never an edit or a removal; a report to Studio (slice 8 decides it).
- `getBranchDashboard` (M04): each count only for a capability the caller holds there (T20): pickups due and held (`confirm_pickups`), lines with uncovered units (`adjust_stock`), unanswered leads and offers to reconfirm (`answer_requests`, through the eligibility predicate, T65).
- Its own plan section, privacy-matrix rows and reviews when it starts.

## 9. Reviews

Three fresh reviews of part 1's build: general; privacy and security (the code never kept or answered, the throttle, T7 by role); money and concurrency (the handover's one transaction, its races with a cancellation, a reissue and a lapse, the ledger's arithmetic on a line with an exception).
