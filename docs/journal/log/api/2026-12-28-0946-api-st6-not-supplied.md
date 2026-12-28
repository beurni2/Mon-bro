#### 2026-12-28 09:46 UTC · api · api/st6-not-supplied · PR none

**Did:** Stage 6's slice 8b, first part (`docs/plans/stage-6-not-supplied.md`, `stage-6-savings.md`): `reportPurchaseNotSupplied` (`services/api/src/campaign-not-supplied.ts`) ends the place and the order in one transaction and owes its buyer all that's left of what they paid. A manager reads the purchases the branch's plans made. A case still open can then only be closed as given back (`studio-decisions.ts` `endsNow`). A saving says what it came to once money went back. Migration 0096. Recorded: PR #509's merge. It went in without a card, under the founder's message of 09:04 UTC in the project chat, « For the next 7-8 hours you can auto approve the recommended merges. », which the coordinator reads as lasting until 17:00 UTC.

**Why:** a shop that can't supply had no way to say it, and its buyer's money would have waited (F12, FQ140; M16, B27).

**Verified:** in the session, on this tree: `tests/src/pro/campaign-not-supplied.test.ts`, `campaign-savings.test.ts`, `tests/src/db/plan-purchases.test.ts`, `campaign-random.test.ts`, the suites of the counter, the savings and the cases; the whole privacy step; the server's unit tests, the contract's tests, the app's and Studio's tests on the contract, lint and types. A fresh reader, every finding corrected. One planted fault isn't caught (the PR says which and why).

**Not verified:** on `dev`: « Participations payantes » stays off there, until the founder's own yes. The two new fields of a saving aren't planted in the matrix's world.

**Decisions and questions:** none new. FQ128, FQ135 and FQ140 apply.

**Next:** `ci`, the pull request, its merge on the founder's card and the coordinator's go; then Studio's operations on a plan (`api/st6-studio`).
