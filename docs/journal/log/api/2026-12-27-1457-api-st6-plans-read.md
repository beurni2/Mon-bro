#### 2026-12-27 14:57 UTC · api · api/st6-plans-read · PR none

**Did:** added `campaigns` to the fields a shop's public page has in `tests/src/counter/storefront.test.ts`, with the empty list it gives when the shop has no plan.

**Why:** `ci`'s job `database-1` failed on it (run 52124616102). That test names every field the page may have, and this branch adds one the contract already promised (`PublicStorefrontView.campaigns`). The branch's own tests of the list are in `tests/src/pro/campaign-reads.test.ts`; this older one hadn't been run in the session.

**Verified:** that file, `storefront-photos.test.ts` and `campaign-reads.test.ts` (34 tests) on a new database. The job's other 1,580 tests, and `database-2`, had passed in that run.

**Not verified:** on `dev`, before its merge.

**Decisions and questions:** None.

**Next:** `ci`, the pull request, its merge on the coordinator's go; then joining and paying (`api/st6-join`).
