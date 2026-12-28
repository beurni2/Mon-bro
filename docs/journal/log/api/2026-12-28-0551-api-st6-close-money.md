#### 2026-12-28 05:51 UTC · api · api/st6-close-money · PR none

**Did:** Stage 6's slice 7c (`docs/plans/stage-6-close-money.md`): the worker's `campaign.place` (`services/api/src/campaign-end.ts` `finishPlace`) gives each buyer who counted the final price, what they paid above it back, and their purchase, in one transaction; any other place ends with its order, whose money is owed back. The database refuses a price without its purchase, or the reverse (`app.check_place_sold`). Migration 0092. Recorded: PR #500's merge.

**Why:** a plan's success is worth something to a buyer once all three are there, and a worker that stops must leave nobody with one alone (spec §12, §13; F09, F11; T36, T39).

**Verified:** in the session, on this tree: `tests/src/pro/campaign-money.test.ts`, `campaign-random.test.ts` (whole plans drawn at random), `tests/src/db/plan-purchases.test.ts`, the suites of the close, the purchase, the reservations and the payments; the matrix's rows of a place, a payment, a reservation and a purchase; the server's unit tests, the contract's tests, the app's and Studio's tests on the contract, lint and types. A fresh reader, every finding corrected. Two planted faults aren't caught, both about the order of the locks (the PR names them).

**Not verified:** on `dev`: « Paid joins » stays off there until 7d.

**Decisions and questions:** none new. ADR-077 to ADR-079 apply.

**Next:** `ci`, the pull request, its merge on the founder's card and the coordinator's go; then what ends a purchase with its money (`api/st6-purchase-ends`).
