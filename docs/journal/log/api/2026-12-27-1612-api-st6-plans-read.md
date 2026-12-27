#### 2026-12-27 16:12 UTC · api · api/st6-plans-read · PR #472

**Did:** merged `main` at `8450b39de` in: the web lane's PR #466, the app lane's PR #473 and PR #471 (a refund or a payout the partner never had, migration 0082). One conflict, the first line of `docs/journal/shared.md`.

**Why:** #471 and this branch both write that line, and GitHub refuses the merge.

**Verified:** in the session, on the joined code: the contract's own tests, the app's reading of the contract, lint and types; `tests/src/pro/campaign-reads.test.ts`, `tests/src/money/payouts.test.ts` and `tests/src/counter/storefront.test.ts` on a new database.

**Not verified:** on `dev`, before its merge.

**Decisions and questions:** None.

**Next:** `ci`, then the merge on the coordinator's go; then joining and paying (`api/st6-join`), whose migration takes the next number.
