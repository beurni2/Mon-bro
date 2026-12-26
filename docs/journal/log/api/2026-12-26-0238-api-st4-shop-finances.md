#### 2026-12-26 02:38 UTC · api · api/st4-shop-finances · PR none

**Did:** Studio's page of a payout names the shop's case about it, resolved or not: `StudioPayout.case`, which the contract had and `getStudioPayout` and `reconcileStudioPayout` never sent (`caseAboutPayout`, `services/api/src/money/reads.ts`; an index in 0067). What the partner holds for a shop, in Studio, says itself whether it's made up (`StudioBranchMoney.simulated`, required). The money tests take away every shop and product they made: `tests/src/db/pack-rows.ts` remembers them, and `removeOrders` (`tests/src/money/orders.ts`) removes them with a sale or without.

**Why:** the web lane read the branch through Studio on its own machine, and found the missing case; it also asked for `simulated`, since a shop with nothing held showed four zeros and nothing to say they weren't real money (T44). `ci` 51881511827 failed in `database-2`: `tests/src/requests/evaluation.test.ts` reads the whole catalog, and `branch-money.test.ts`, which runs before it there, left 40 made-up categories in it. `removeOrders` found a shop by its order, so one made without a sale stayed, and `terms` made a second shop even when it was given one. The same cause as on 25 December, for shops that have an order (`docs/journal/log/api/2026-12-25-1213-api-st4-payments.md`).

**Verified:** in the session, on `main` at `ac5df48`:
- The failure again on one database, with five categories left before the evaluation; then each money and support test file followed by a count of what's left: nothing in the catalog, the shops or the towns, and the evaluation 13 of 13 after them.
- `src/support` and `src/studio` 264 tests, `src/db` with the script, the simulated partner and the payout reads 587, `payouts.test.ts` with the upgrade and the migrations 65; `services/api`'s unit tests; the scanner's own 26.
- The privacy matrix's rows of a payout, of the sales held and of the cases about a payout, with the payout a shop asked about, for every role; the contract's checks and Studio's type check and unit tests.

**Not verified:** as in the entry before.

**Decisions and questions:** None.

**Next:** `ci`, the PR and its merge; then `api/st4-paid-decisions` (migration 0068).
