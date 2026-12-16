#### 2026-12-15 23:04 UTC · api · api/st2-stock-exceptions · PR none

**Did:** Recorded PR #164's merge (`4170c94`, 22:30 UTC) and its runs on `main`. Added `docs/plans/stage-2-stock-exceptions.md` and built slice 5's part 2, spec §9's physical exceptions: migration 0028 (a line's uncovered units, `app.stock_exception` and its snapshot, checked at commit), receipts, merges and releases covering first, counts and discrepancies uncovering promised units instead of refusing or taking them, `Reservation.stock_exception` read at each read, and the contract's optional `StockCounts.uncovered` and `StockMovement.uncovered_delta`.

**Why:** spec §9: a physical shortfall keeps the reservations made, flags them and stops new ones from the line until it is settled; the next slice in `docs/plans/stage-2-api.md` section 2.

**Verified:** On `main` at `4170c94`: `ci` (run 49663752658), `web` (49663752493) and `deploy-dev` (49663752817: `0027_reservations.sql` applied, the API's health check 200, the probe's 98 checks) green. In the session against Docker's Postgres 17.11: every DB test (70 files, 983 tests); the privacy suite (53); `services/api` 229 unit tests; `packages/contracts` 1336 and its OpenAPI check; root `pnpm run typecheck` and `pnpm run lint`; the copy lint.

**Not verified:** `ci` on this commit; `app` on `4170c94` (running at 22:52 UTC); anything of 0028 on `dev`.

**Decisions and questions:** Three readings, in the plan's section 7: units received, a merge in and a release cover the uncovered first (the plan had said a count settles it); every reservation of the line is flagged while it lasts, not only the ones a count could name; no event or Studio queue yet. The app lane asked that this merge only after its PR taking the two new fields, and is told the identity.

**Next:** three fresh reviews; `ci`; the PR, naming the app lane; the founder's card; the merge after the app lane's PR.
