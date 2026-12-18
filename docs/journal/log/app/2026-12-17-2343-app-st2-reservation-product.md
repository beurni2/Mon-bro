#### 2026-12-17 23:43 UTC · app · app/st2-reservation-product · PR none

**Did:** Mes réservations' and Accueil's reservation cards draw the reserved product's catalog photo, labelled, and « Neuf · quantité 1 », as F38 and F01 do, from `ReservationSummary.product` (the api lane's PR #184): `apps/mobile/src/api/shapes.ts` `isReservationSummary` requires it; `src/api/reservations.ts` `ownReservation` keeps the condition and the variant's id, title and approved image (`photoOf`); `src/api/cache.ts` `BUSTER` "6"; `src/requests/reservationWords.ts` `reservationCardOf` `line` and `photo`; `src/screens/MyReservations.tsx` `ReservationCard`; `src/screens/Find.tsx` `EntryPhoto` shows the labelled placeholder when a photo can't be loaded. Plan: `docs/plans/stage-2-app-reservation-product.md`. B04 / Retrait du jour's and B22 / Mes réservations' inventory rows lose their difference. The lane's state also records PR #188's merge and PR #191, as `app/st2-pickup-code` does, since this branch starts from `main` without them.

**Why:** Slice 7b built F38 and F01 without the photo or the condition, which the list didn't carry; the api lane's PR #184 adds them (on `dev` since 23:31 UTC on 2026-12-17).

**Verified:** In `apps/mobile`: `npx tsc --noEmit -p .`, `npx eslint src app tests fixtures`, the copy lint, `CI=1 npx jest` (63 suites, 1 837 tests), among them `tests/my-reservations.test.tsx` "a reserved variant's approved photo shows on its card, labelled, and only its public derivatives are kept (ADR-046)", which fails with `EntryPhoto`'s `onError` taken out. One fresh subagent review: 1 must-fix, 6 should-fix and 3 nits, all fixed or answered. At the root: `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`.

**Not verified:** The `app` run's shots against F38 and F01; on `dev`, a real photo (the dev catalog's sample variants have none).

**Decisions and questions:** The saved list keeps the photo's public derivatives (ADR-046), as Mes produits does, though the api lane's relay suggested keeping none: nothing private is in them, and the restored cards would otherwise show the placeholder until the list is read again. `alternative` stays off the card, as on B22's page and in the frames.

**Next:** `ci`, the PR, its `app` run beside F38 and F01, the founder's card.
