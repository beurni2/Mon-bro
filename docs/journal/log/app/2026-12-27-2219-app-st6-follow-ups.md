#### 2026-12-27 22:19 UTC · app · app/st6-follow-ups · PR none

**Did:** Two follow-ups of the Plans d'offre: a stock line's older movements (M11), and « Ma réservation » that finds out by itself (B23): `src/pro/StockFlow.tsx`, `src/screens/Stock.tsx`, `src/api/catalog.ts`, `src/api/cache.ts`, `src/requests/ReservationFlow.tsx`; `docs/plans/stage-6-app-follow-ups.md`. The last PR's merge and `main`'s runs after it recorded.

**Why:** A plan that succeeds records one movement for each of its buyers, which pushes a line's others past the fifty the page read; and more buyers wait at a counter with their code on screen. spec §9, §14; ux §14, §16; T13, T22, T25, T41, T52, T53; FQ50.

**Verified:** Types, ESLint, Prettier and the copy lint clean; the app's whole suite, 5,334 tests. The whole suite named one test to correct, the reservation at its deadline (`tests/reserve.test.tsx`): the page is read again now, and the fake server's clock stood still there too; it goes on with the phone's, as in the pickup's tests. A fresh review: every finding corrected with its test (the plan's Checks). The mistakes planted in the code were each noticed.

**Not verified:** On `dev`, or at a real counter with two phones. The pictures are to come.

**Decisions and questions:** None. One line for all of a plan's buyers waits until a movement names its plan.

**Next:** `ci`, the PR, its pictures, the approval and the coordinator's slot. Then `app/st6-around`, once a shared link opens a page on `dev`.
