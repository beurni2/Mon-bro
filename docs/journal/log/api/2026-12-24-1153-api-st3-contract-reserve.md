#### 2026-12-24 11:53 UTC · api · api/st3-contract-reserve · PR none

**Did:** Stage 3's slice 2c, the contract's part 3 (`docs/plans/stage-3-contract.md` section 3; ADR-072): `ReservationCreate.source` is an offer, a price of the day or a private answer; `Reservation` and `BranchReservation` say which; the request and the offer are an offer's alone, and a receipt's warranty is optional; `PRICE_STALE` and `RESERVATION_LIMIT`; examples of a reservation, its review and its receipt at a price. The API answers both new sources INVALID_REQUEST naming `source.type` until slice 6 (`services/api/src/reservations.ts` `notServedYet`), and an offer without its `branch_id` INVALID_REQUEST naming it. FQ117 added. Recorded the merge of PR #340.

**Why:** the app lane builds B22 at a price on the mock while slice 6 is served. It waited for the app's readers to accept a reservation without a request (PR #335).

**Verified:** the contracts' suite, the app's reader of every example (`apps/mobile/tests/api-shapes.test.ts`), the types of every package, `tests/src/counter/reservations.test.ts`; on `main` at `d1fab98`: contracts 1,829 passed, the API's application 11, reservations and the comparison 51. One fresh review of this slice, and slice 6's three on the same contract: no leak. What they found is in the PR.

**Not verified:** nothing serves the two sources yet; slice 6 is written against this contract and passes its own suites.

**Decisions and questions:** FQ117, how many reservations an account may hold at once at such prices: 5 by default.

**Next:** `ci`, the PR, its approval, the squash; then slice 5 (`api/st3-inquiries`).
