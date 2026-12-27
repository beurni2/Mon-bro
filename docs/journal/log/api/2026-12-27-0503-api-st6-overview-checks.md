#### 2026-12-27 05:03 UTC · api · api/st6-overview-checks · PR none

**Did:** Studio's overview (`getStudioOverview`, S01) counts the addresses sent and waiting for a check of their own (FQ146), beside the shops' files: `branch_checks` in the contract's `StudioQueue`, in its four examples and in `services/api/src/studio.ts`. Only a role that may list them gets the count, as for every queue. The plans of the overview and of the addresses' check say so. PR #450's merge is recorded.

**Why:** Studio's page for these addresses is on `main` (the web lane's PR #449) and its home already has their line, which waits for the count: `docs/plans/stage-4-branch-check.md` section 6.

**Verified:** `tests/src/pro/studio-branch-checks.test.ts`: the count beside the list's own length, with an address approved, one asked again, one refused, one waiting and one not sent. `tests/src/studio/overview.test.ts`: the queue for the roles whose list answers them, and for no other. The overview's rows of the privacy matrix; the contract's tests; Studio's unit tests; types and lint. A fresh reviewer found nothing serious and six points, each corrected.

**Not verified:** the line on Studio's home against `dev`, which the merge brings.

**Decisions and questions:** the list was closed until Studio knew the word, so that no Studio reads a queue it can't name; the one on `dev` before PR #449 would have passed over it.

**Next:** its pull request and the founder's card.
