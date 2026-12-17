#### 2026-12-17 06:16 UTC · api · api/st2-reservation-product · PR none

**Did:** `ReservationSummary` gains a required `product: OfferProduct` (`packages/contracts/src/schemas/counter.ts`; the `listMyReservations` example in `fixtures/counter.ts`; `openapi.json`), built by `services/api/src/reservations.ts` `summaryOf(row, deps)` through `productOf`, the function `Reservation`'s `termsOf` uses; `authz/projections.ts` `self` and the leak scanner's copy (`tests/src/privacy/scanner.ts`) name it; `tests/src/counter/reservations.test.ts`'s list test checks each summary's product against its reservation's, over two variants at two shops, and the version reserved after the variant's next is published (T72); the scanner's `SIGNED_URL_AT` names the squares' place in `getReservation` and `listMyReservations`. A fresh review of the change, before this commit: no blocker or high, its two medium findings fixed (section 4's row). The plan: `docs/plans/stage-2-reservation-product.md`. The journal notes PR #180's merge, recorded in full on `api/st2-accounts`.

**Why:** The app lane's ask (2026-12-17 05:07 UTC) for its slice 7b: handoff 3's F38 and F01 draw each reservation with its catalog photo and condition, which the list didn't carry; promised at 05:12 UTC as its own small PR.

**Verified:** On fresh databases in the session: `tests/src/counter/reservations.test.ts` (32); the privacy suite alone (53 tests, 325 s), the matrix's `listMyReservations` row through the scanner's whitelist; the contract's tests (1 336) and `openapi:check`; `apps/mobile/tests/api-shapes.test.ts` (28), the app lane's guards over the contract's examples; `services/api`'s unit tests (238); the root typecheck and lint; format, the copy lint, the journal checks, `ci_config_guard.py` and `log_numbers.py`.

**Not verified:** `ci` on this commit; `dev` (after the merge).

**Decisions and questions:** Required, not optional: every answer carries it, and nothing in `apps/mobile` or `apps/studio` builds a `ReservationSummary` on `main`. `title` stays beside it, for the app's offline Home. No new FQ or ADR.

**Next:** `ci`; the PR; a journal-only commit with its number; the founder's card; tell the app lane once it's on `main` and `dev`.
