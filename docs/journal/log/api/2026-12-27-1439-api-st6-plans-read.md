#### 2026-12-27 14:39 UTC · api · api/st6-plans-read · PR none

**Did:** took one example out of the contract (`packages/contracts/src/fixtures/price-inquiries.ts`, `getMySavings`): a purchase given back whole, with nothing saved on it. The example that stays shows a part given back, whose saving doesn't change. The contract's fields and words are as they were.

**Why:** `ci`'s job `mobile` failed on it (run 52122651498, `apps/mobile/tests/api-shapes.test.ts`). The app refuses a saving that isn't its reference less what was paid, so it would refuse the whole page of « Mes économies ». The session's own run of that test had failed too, and its result was missed before the push. No answer carries these fields before `api/st6-not-supplied`, which now waits for an app that reads a whole refund (`docs/plans/stage-6-reads.md` section 1); the app lane has been told what to change.

**Verified:** the app's shape tests (58), the contract's tests, the API's own test of its answers, the lint, and `openapi.json` written again. The other 4,854 tests of the app had passed in that run.

**Not verified:** on `dev`, before its merge.

**Decisions and questions:** None.

**Next:** `ci`, the pull request, its merge on the coordinator's go; then joining and paying (`api/st6-join`).
