#### 2026-12-18 06:14 UTC · web · web/st2-overview-queues · PR none
**Did:** Fixed a fresh review's nits (a subagent given the diff and nothing of this work; no must-fix or should-fix): the `pilot` example's catalogue queue counts 2, as Studio's catalogue list example (`listStudioCatalogSubmissions` "waiting": a shop's proposal and a buyer's suggestion) holds, not 1, so the previous entry's "one item in each queue's own example" was wrong for that queue; both examples' summaries say what they hold ("Stage 0's" dropped); `openapi.json` written again; `e2e/overview.spec.ts` reads 2 on the pilot's catalogue tile. Two stale lines from before PR #194 corrected: `apps/studio/src/overview.ts`'s header and `design/reference/INVENTORY.md`'s `S01 / Bureau / files de Litiges` row said reported requests have no link.

**Why:** The review; T50's inventory says what is built.

**Verified:** `packages/contracts` tests (1344); Studio's typecheck, ESLint on the two files, `e2e/overview.spec.ts` (23 passed) against the mock with the new `openapi.json`; the whole suite passed on `dc5b611` (370), and Studio's code changed since only in a comment.

**Not verified:** `ci`, `web` and `app` (for the inventory's line) on this commit.

**Decisions and questions:** None.

**Next:** `ci` and `web` green; open the PR; a journal-only commit with its number; the founder's card; merge once the app lane's freeze lifts and the coordinator gives the go.
