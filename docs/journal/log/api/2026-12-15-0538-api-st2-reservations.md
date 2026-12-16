#### 2026-12-15 05:38 UTC · api · api/st2-reservations · PR none

**Did:** Recorded PR #161's merge (`cd61817`) and `main`'s runs on it. Added `docs/plans/stage-2-reservations.md` and built slice 5's part 1: migration 0027 (a request's `reserved_until` and `app.intent_state`; `app.reservation`, `app.purchase`, `app.pickup_credential`; `stock_move`'s `reserve` and `release` for a reservation; `reservation_whole` at commit; the `reservation.lapse` job; three outbox events; the `pickup_reissues` limit); `services/api/src/reservations.ts`'s eight operations; `reservation-holds.ts` and `reservation-lapse.ts`; `request-state.ts` in every read of an active request; `pickup-codes.ts`; `holdDeadline` in `@monbro/domain/time`; the contract's movement reasons and source; the whitelists, the scanner and the privacy matrix's eight rows.

**Why:** Stage 2's slice 5 (`docs/plans/stage-2-api.md` section 8): the buyer reserves a reviewed offer, shows a code at the counter, and the hold lapses on time (spec §4, §14; B22, B23, M12; A05, A08).

**Verified:** in the session against Docker's Postgres 17.11: `tests/src/counter/reservations.test.ts` (22) and `tests/src/db/reservations.test.ts` (12); every DB test (969, `offers.test.ts`'s unknown aggregate now `purchase`); the privacy suite (52); `services/api` 229, `packages/domain` 262, `packages/contracts` 1336 unit tests; root `pnpm run lint`; the copy lint.

**Not verified:** `ci` on this commit; the three fresh reviews. Root `pnpm run typecheck` fails in the app lane's `apps/mobile/src/api/catalog.ts` and `src/pro/catalogWords.ts` until its PR reads the new reasons and source. Nothing on `dev` yet.

**Decisions and questions:** an older offer version is OFFER_STALE whatever its terms (no oracle on hidden versions, T8); a lapse is read at every read and released once by the job or the next command on its line; the request's other offers read as they are to the buyer and ended to their branches; threads read-only while reserved, FQ85 to ask; `storefront_id` waits for slice 7.

**Next:** three fresh reviews and their fixes; FQ85 from the coordinator; once the app lane's PR is on `main`, merge it in, open the PR and post the founder's card.
