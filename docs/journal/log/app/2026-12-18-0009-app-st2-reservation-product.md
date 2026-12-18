#### 2026-12-18 00:09 UTC · app · app/st2-reservation-product · PR #193

**Did:** B23 opened from Mes réservations' kept copy (F48 offline, or a failed read online) now draws the reservation's catalog photo and « Neuf · quantité 1 », which the list keeps since this branch, where it drew the title and « Quantité 1 » alone: `apps/mobile/src/requests/pickupWords.ts` `productOf`, `src/screens/Pickup.tsx` `ProductHead` (`PickupProduct.photo` always there). Recorded PR #193, PR #191's merge as `6274c13`, and the merge of `main` into this branch (`9b396ee`) in the lane's state, its PR table and progress.

**Why:** PR #191 merged first, so this branch merged `main` in; the kept copy now carrying the product, F48 can draw it as its frame does.

**Verified:** `tests/pickup.test.tsx` "opened offline, B23 shows the reservation as Mes réservations kept it, its code masked (F48)" and `tests/pickup-words.test.ts` "F48: …" check the photo and the line. In `apps/mobile`: `npx tsc --noEmit -p .`, `npx eslint src app tests fixtures`, the copy lint, `CI=1 npx jest` (65 suites, 1 892 tests). `ci` 50186140263 passed on `e7cdac8`. At the root: `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`.

**Not verified:** `ci` on this commit; the `app` run's shots against F38, F01 and F48.

**Decisions and questions:** None.

**Next:** The `app` run beside F38, F01 and F48; the PR's Evidence; `mergeable_state`, a trial merge with `main`, the founder's card. For PR #191: once `main`'s `deploy-dev` passes, the coordinator, `app-preview` and the founder's steps to try B23 on `dev`.
