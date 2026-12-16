#### 2026-12-16 20:26 UTC · api · api/st2-storefront · PR none

**Did:** Fixed or answered three fresh reviews of `1327b65` (no blocker; section 4's row). `authz/decide.ts`: `storefront.public` takes the branch's facts and `storefrontPublished` decides (approved or restricted, the branch there when Studio decided), asked by both reads, the other branches and the preview (T6). FQ88 and its default in `docs/QUESTIONS.md`. `storefront.ts`: `branchLines` (each branch's standing and publication in one statement), the public read without photos and NOT_FOUND if unpublished on a second look, the summary and page in one statement, the page in its index's order (`reviews.ts` `listBranchReviews` too), the preview not holding grants. `review-reads.ts` `publicColumns`. Tests: the hidden cursor's page, a malformed cursor, a rounding tie, FQ88's branch; the matrix's published suspended branch, narrower name sentinels, the reviews' ids, the planted zones.

**Why:** The reviews found the publication rule outside the authorization module, a branch added after approval published as verified, the summary and page able to disagree, and gaps in what the tests and the matrix proved.

**Verified:** On a fresh database (0001 to 0030): every DB test (74 files, 1021), the privacy suite (53), `services/api` 230 and typecheck, root `pnpm run typecheck` and `pnpm run lint`, Prettier, the journal checks. Two leaks planted for a moment in `storefront.ts` (other branches by zone; hidden reviews listed) failed the matrix, then were removed. `EXPLAIN` of the page's query: an index scan on `review_by_branch` with the keyset in its condition.

**Not verified:** `ci` on this commit; the reads on `dev` (after the merge).

**Decisions and questions:** FQ88 (the coordinator's number), default built: a branch added after Studio decided its merchant stays off the public page until the founder answers; text edited after approval shows at once. The response's time stays public, as the contract says (flagged under FQ44). A per-caller limit stays a follow-up before `prod`.

**Next:** `ci` on this commit, then open the PR (section 1's "Next, in order", step 2).
