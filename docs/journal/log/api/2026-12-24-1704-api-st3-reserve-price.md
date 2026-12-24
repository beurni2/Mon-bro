#### 2026-12-24 17:04 UTC · api · api/st3-reserve-price · PR none

**Did:** Stage 3's slice 6 (`docs/plans/stage-3-reserve-price.md`; ADR-072): `previewReservation` and `createReservation` at a price of the day or at a private answer (`services/api/src/price-reservations.ts`), after which it's the reservation Stage 2 built (`reservation-making.ts`); a cancellation, a handover, a case and a lapse touch a request only when there is one. Migration 0052: the source on `app.reservation`, with its id and version, and the database's own checks. 5 units a reservation, one held for a buyer, a branch and a pack (FQ115), 5 in all at such prices (FQ117), 60 tries in 10 minutes. `reservable` is true in the comparison and in what a buyer asked for. Recorded the merge of PR #344, and brought `docs/journal/shared.md`'s state up to Stage 3. On `dev`, with the founder's yes, ran the seed of the sample prices (`ops` run 51629625788): no price written, since no pack is followed there yet.

**Why:** spec §9, §14; ux §08: a buyer who found a price reserves it, instead of describing it again in a request.

**Verified:** `tests/src/counter/price-reservations.test.ts` (each path for both sources, on a fake clock and on real connections), `tests/src/db/reservation-sources.test.ts`, the whole privacy matrix; on this `main`, in a session, those two files, the reservations', purchases' and reviews' (142 tests) and the matrix's own checks (55). 32 deliberate breakages, each caught by a test. With 5,000 prices: a review at a price takes 14 ms and a reservation 26 ms (medians), the comparison and the list as before. Three fresh reviews (the slice, privacy, stock and races; 428 rounds of random traffic at once sold no unit twice), then a fourth that read their fixes: no must-fix, and 18,000 calls in 60 seconds with no error, no deadlock and nobody over five.

**Not verified:** nothing on `dev` until the founder follows a pack and opens Le Prix du Jour. The app's page of it comes with its own slice.

**Decisions and questions:** FQ115 and FQ117 stand on their defaults. A pack merged while its reservation waits answers `PRICE_STALE`: the buyer reviews again.

**Next:** `ci`, the PR, its approval, the squash; then price alerts (`docs/plans/stage-3-api.md` section 10).
