#### 2026-12-27 03:21 UTC · api · api/st4-branch-check · PR none

**Did:** Studio's check of a shop address by address (`docs/plans/stage-4-branch-check.md`). Migration 0077: a shop's file judges the addresses that were there when it was first sent (`branches_until`); one added later has its own check (`app.branch_check`, its history, its documents). `app.branch_published` decides, for the public page and for the eligibility predicate. The owner sends it (`submitBranchCheck`), Studio lists, reads and answers it (`listStudioBranchChecks`, `getStudioBranchCheck`, `decideBranchCheck`). `updateBranch` takes a zone while nobody has judged the address. T65's words and FQ146 say it. PR #444's merge is recorded.

**Why:** the founder's answer to FQ146, 01:24 UTC on 2026-12-27: « No, check it first ».

**Verified:** the shops', Studio's, requests', prices', counter's and database's tests that touch an address; the new operations' rows of the privacy matrix, for every role; the leak scanner's 27; the contract's 2 383; the unit tests of the API, the domain, `tools/ops` and Studio; types, lint and copy. A fresh reviewer found no way for an unchecked address to meet a buyer, and seven points, each corrected with its test: Studio's approval and the owner's edit at the same instant could stop each other when a request was open there, and the edit answered an error; an address that had sold before could move its zone; the shop's staff elsewhere learnt that the address was there; the upgrade's test missed an address added between a file's sending and its decision; three tests said less than the plan; a file took a document about an address it doesn't judge; four sentences of the contract.

**Not verified:** the whole privacy matrix, which `ci` plays; on `dev`, until it's merged; in the app and in Studio, whose pages come in their own pull requests.

**Decisions and questions:** FQ146's defaults: a refusal is final for that address, which may be added afresh; an approval isn't taken back there, S14's suspension being the remedy; the zone moves only while nobody has judged the address and it has told no buyer anything.

**Next:** its pull request and the founder's card, which shows T65's new words; then the count of addresses waiting in Studio's overview, once Studio's page knows it.
