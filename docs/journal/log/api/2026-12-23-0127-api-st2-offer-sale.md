#### 2026-12-23 01:27 UTC · api · api/st2-offer-sale · PR none

**Did:** An offer sold can be sold again once its buyer reopens the request for another unit: `services/api/src/offer-states.ts` `reservationOf`, one condition for every reader and for `withdrawOffer`. `BranchOffer` gains two optional fields: `accepted_at` (when its buyer accepted it by reserving it, there while it reads reserved) and `previous` (the shop's own version before). The plan is `docs/plans/stage-2-offer-sold.md`. Records PR #288's merge and its runs on `main`.

**Why:** Spec §4 reopens a fulfilled request "for another unit", and `renewIntent` promises that every earlier offer then waits for its shop. The offer handed over read `reserved` for good, so the one shop that had sold couldn't sell a second unit. The app lane's reviewer saw half of it in the code. The two fields are what M06 / Révision acceptée draws (handoff 3's F24).

**Verified:** In the session, on fresh Postgres databases: `tests/src/counter/purchases.test.ts` (23, 4 of them new), `tests/src/requests/offers.test.ts` and `tests/src/counter/dashboard.test.ts` (33), `reservations`, `leads`, `threads` and `requests` (110), `moderation`, `db/offers` and `db/reservations` (46). The new tests failed on `main`'s code. The contract's suite (1,619), the app's `tests/api-shapes.test.ts` (40), types and eslint. The privacy suite: 56 of 57 on the first run, the one failure a planted sign-in code found by chance in a request's random id (`docs/LIMITATIONS.md`, 2026-12-23); that file run again: passed.

**Not verified:** `ci` on this commit; nothing on `dev`.

**Decisions and questions:** No question. A fresh review before this commit found no must-fix; its five should-fix changed the first shape (`accepted`, kept after a sale, told a sales clerk that a pickup was completed, T20), read the date in the state's own statement, and added the cases above. A refusal of the revision was set aside: it would keep that shop from selling again. The shop reads when its offer was accepted, not the reservation's id or state, since the staff who answer requests may not all read reservations (T20).

**Next:** Push; `ci`; the PR; the founder's card; the squash, once the evaluation's run on `dev` has ended and `api/st2a-ci-overrides` and its pins have merged; then a word to the app lane. The evaluation: `ai-eval` 51218393011 waits for run `aev_a3gz2reecqL8ci_b9ukQqA` (276 of 750 cases at 01:24 UTC).
