#### 2026-12-20 19:51 UTC · web · web/st2a-studio-indexing-reason · PR none

**Did:** Slice 5b of `docs/plans/stage-2a-web.md`, on the mock from the api lane's indexing contract (PR #231, `df5cef4`): S02 / Indexation's retry takes F25's "Motif" (`apps/studio/src/indexing.ts` `retryTypedOf`, `retryBody`; `app/(studio)/catalogue/indexation/[id]/steps.ts` `retry`, `flow.tsx` `FormView`, with Studio's reason field and the access card); the list reads `pending` as waiting only and `running` and `stale` apart when the API gives them (`pickJobPage`; `indexation/page.tsx` `COUNTED`, `Health`); F23's reindex card and F26's rows from `getStudioReindex`, only while a reindex is under way (`pickReindex`, `progressOf`; `Progress`, `Suspended`); each job's model by the API's word (`pickJob`, `modelWords`; `[id]/page.tsx`). New strings, fixtures, tests and the three S02 / Indexation rows in `design/reference/INVENTORY.md`. Records PR #232's merge (`697d851`) and `main`'s green runs on it.

**Why:** The api lane's promise to this lane (2026-12-19): a retry's reason kept in the job's history, the counts apart, the reindex's progress and the job's model; its part 2 makes the reason required only after Studio sends it (ai §17, §17.1; T54).

**Verified:** In `apps/studio`: `pnpm run -s typecheck`; root `pnpm run -s typecheck`; ESLint; the copy lint (0 findings); Vitest, 56 files, 1,156 tests; the build; the whole smoke suite, 456 of 456 (10.2 min), after a fresh review's fixes; the screenshots `S02-indexation`, `-suspendue`, `-echec` read against F23, F25 and F26. `pnpm run -s format:check`, `tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`. On `main` at `697d851`: `ci` 50667256477, `web` 50667256518, `deploy-dev` 50667256601 and `app` 50667256507 green.

**Not verified:** `ci`, `web` and `app` on this push; `dev` (the indexing routes are the api lane's slice 6, and its part 2's reason).

**Decisions and questions:** F23's card is drawn only while a reindex is under way (running or suspended), as the frame has it: a reindex done and the first indexing get no card, since the contract doesn't tell the first indexing from versions published since. A count the API leaves out is shown with no figure, never 0. The model row says whose model it is ("Modèle", "Modèle utilisé", "Modèle configuré"). No new FQ or ADR.

**Next:** `ci`, `web` and `app` green, then open the PR and post the founder's card; on its merge, tell the api lane its part 2 may make the reason required.
