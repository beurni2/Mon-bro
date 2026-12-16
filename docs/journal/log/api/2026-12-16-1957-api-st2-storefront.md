#### 2026-12-16 19:57 UTC · api · api/st2-storefront · PR none

**Did:** Recorded PR #172's merge (`09a7585`, 18:58 UTC) and its runs on `main`: `ci` 49878489411 green, `deploy-dev` 49878489605 green (0030 applied, health 200, the probe's 105 checks passing). Built slice 7's part 1 (`docs/plans/stage-2-storefront.md`), with no migration and no contract change: `authz/decide.ts`'s `storefront.public`; `services/api/src/storefront.ts` with `getPublicStorefront` (W03, B31: the storefront without photos until part 2, the merchant's other branches, `server_time`) and `listStorefrontReviews` (visible reviews by month, then id; a branch's review as the cursor; a summary to one decimal), and `getStorefrontPreview` moved from `pro.ts`; `review-reads.ts` `publicReviewOf`; the `storefront` whitelists and the scanner's copy; `tests/src/counter/storefront.test.ts` (4); the privacy matrix's two rows, its world's requests place now published, with two purchases handed over and reviewed (one answered, one hidden).

**Why:** Slice 7 (`docs/plans/stage-2-api.md` section 10): the web lane's W03 and the app lane's B31 read these two. Split in two PRs: part 2 makes the branch photos' public copies, which needs a migration and an ADR for removing them automatically.

**Verified:** In the session, Postgres 17.11, migrations 0001 to 0030 fresh: every DB test (74 files, 1021 tests); the privacy suite (53); `services/api` 230 unit tests and typecheck; the OpenAPI check; root `pnpm run typecheck` and `pnpm run lint`; the copy lint; Prettier; `journal_check.py --branch` and `--all`, `ci_config_guard.py`, `log_numbers.py`.

**Not verified:** `ci` on this commit; the three fresh reviews; the two reads on `dev` (after the merge).

**Decisions and questions:** A storefront is published once its merchant's verification is approved or restricted; a closed or suspended branch stays published, reading `closed` (FQ42). No per-caller limit on these public reads: the site calls the API from one address, so one per address would limit the site; a follow-up before `prod`, departing from `docs/plans/stage-2-read-limits.md` section 1 (the plan's section 2). Part 2 needs an ADR number from the coordinator. No new FQ.

**Next:** Three fresh reviews of this commit, then the PR (section 1's "Next, in order", step 2).
