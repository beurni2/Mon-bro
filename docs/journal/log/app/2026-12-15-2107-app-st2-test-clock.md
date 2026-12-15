#### 2026-12-15 21:07 UTC · app · app/st2-test-clock · PR none

**Did:** Kept the Trouve-moi ça draft that `apps/mobile/tests/edit.test.tsx` "Changer de produit: B05 inside the edit, then one edit with the new product and the requirements whole" saves at the time the test runs (`new Date().toISOString()`), not at a fixed `2026-12-08T08:00:00.000Z`. `src/requests/draft.ts` `draftOf` drops a draft kept more than `KEPT_DAYS` (7) days ago by the phone's clock, so from 08:00 UTC on 2026-12-15 the edit's read of the draft deleted it and the test's last check (Trouve-moi ça's draft as it was, T66) found none. It failed `ci`'s node job on `main` at `0e4a85a` (run 49644071868, 1 of 1 511 app tests) and on every branch since 08:00 (the api lane's `api/st2-reservations`, run 49645176974), whatever the change; `deploy-dev` at `0e4a85a` (49644071871) stopped at "wait for ci". Recorded PR #162's merge (`0e4a85a`, approved at `7478aea` at 20:48 UTC) and `main`'s runs at `89947e8` and `0e4a85a` in the state, the PR table and the progress file.

**Why:** A test must pass whatever the day it runs; the app's rule (a draft older than 7 days is gone) is right and stays.

**Verified:** `CI=1 npx jest tests/edit.test.tsx -t "Changer de produit"` passes; the whole app suite (`CI=1 npx jest`, 53 suites, 1 511 tests) passes on today's clock and with the clock moved 60 and 1 100 days ahead (`faketime -f '+60d'` and `'+1100d'`), so no other app test depends on the date. `pnpm run typecheck`, `npx eslint .` and the copy lint clean in `apps/mobile`; `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py` and `pnpm run format:check` passed.

**Not verified:** This commit's `ci`; the `app` workflow (this branch changes no screen).

**Decisions and questions:** The other lanes' suites weren't run with the clock moved: theirs passed on `main` at `0e4a85a`.

**Next:** `ci` here, the PR and the founder's card; once merged, tell the coordinator and the api lane, then slice 6c from `main`.
