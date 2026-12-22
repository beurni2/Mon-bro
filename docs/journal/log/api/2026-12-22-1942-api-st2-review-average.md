#### 2026-12-22 19:42 UTC · api · api/st2-review-average · PR none

**Did:** `listStorefrontReviews` (`services/api/src/storefront.ts`) gives an average below 5 as 4.9 at most; every other average keeps its rounding, half away from zero. The contract's `RatingSummary` says so (`packages/contracts/src/schemas/counter.ts`, `openapi.json`), and `docs/plans/stage-2-storefront.md` sections 2 to 4. Records PR #280's merge and its runs.

**Why:** The web lane's ask (PR #278): 4.96 was rounded to 5, so W03 showed a perfect score for a shop someone had rated 4, and the site can't tell the two apart from one decimal.

**Verified:** In the session: `tests/src/counter/storefront.test.ts` (5) on a database, its new case failing with the old rounding; `packages/contracts` (1,619) and `openapi.json`; types, eslint. PR #277's runs on `main`: `ci` 51130926987 and `deploy-dev` 51130927094, green. A fresh review: no fault in the behaviour; three wording findings, fixed.

**Not verified:** Nothing beyond the session and `ci`.

**Decisions and questions:** A display rule, reversible, noted in the PR: only a perfect average reads 5.

**Next:** Push; `ci`; the PR; the founder's card; the squash; tell the web lane once it's on `dev`.
