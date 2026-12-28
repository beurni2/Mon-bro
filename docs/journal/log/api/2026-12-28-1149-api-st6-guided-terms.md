#### 2026-12-28 11:49 UTC · api · api/st6-guided-terms · PR none

**Did:** Stage 6's slice 10, part 1 (`docs/plans/stage-6-guided-terms.md`): a shop says a plan's terms in one sentence, and `services/api/src/campaign-guidance.ts` answers the values for M13's fields. The model only says which words say what. `ai/campaign.ts` reads each number in the whole stretch of words around its quote, `ai/days.ts` the days in branch time, and `ai/contacts.ts` takes phone numbers out without losing the sums beside them. The mode `merchant_offering_plan_creation`, its session and its usage: migration 0099. Recorded: PR #516's merge.

**Why:** ai §10.1 has the guided terms for a shop's plan, and M13's slice in the app waits for them (`app/st6-guided-terms`).

**Verified:** in the session, on this tree: the AI's and the authorization's unit tests; `tests/src/pro/campaign-guidance.test.ts` and the suites of the sessions, the budget and the usage; the matrix's four rows with the words planted; the contract's tests, lint and types. A fresh reader read it three times; every finding that blocked is corrected.

**Not verified:** a live model: every role is the test adapter (FQ93), until part 2's evaluation.

**Decisions and questions:** none new. FQ59, FQ62 and FQ93 apply.

**Next:** `ci`, the pull request, its merge on the founder's approval and the coordinator's go; then part 2.
