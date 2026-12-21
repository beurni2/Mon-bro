#### 2026-12-20 23:55 UTC · api · api/st2a-semantic · PR none

**Did:** Recorded [PR #235](https://github.com/beurni2/Mon-bro/pull/235)'s merge (slice 3b's part 2, squash-merged as `a6fa789` at about 22:13 UTC at the founder-approved `7d9f266`) and its runs on `main` and `dev`, and corrected the time in `5e776fe`'s log entry: PR #235 opened at 21:14 UTC, not 21:17. Built slice 3b's part 3, retrieval by meaning in Trouve-moi ça's guidance sessions, with no migration and no contract change (`docs/plans/stage-2a-retrieval.md` section 4, "Retrieval by meaning"; ADR-063, proposed). A message's words, without contact details and then without amounts (`services/api/src/ai/query.ts` `queryText`), are embedded with no transaction open (`services/api/src/intent-guidance.ts` `prepared`), while `ai_embeddings` is available and the API's embedding model is the serving one. The vector is kept in `app.ai_cache` for the account's session for 24 hours (`queryKey`). Entries within the distance join the model's context after the candidates and the entries the words name, filling the places left of ten (`meantProducts`, `contextFor`). A product found by meaning alone is heard as `inferred` (`asHeard`). The embedding's usage is charged to `individual_search` with the language call. `Deps.embedding` was added. The privacy world turns `ai_embeddings` on, and the scanner reads every text embedded. ADR-062 is marked approved. One fresh review was fixed: 1 must-fix, 5 should-fix and 4 nits (PR table).

**Why:** Part 3 of the plan, as the founder chose on this thread's card at 23:16 UTC on 2026-12-20 ("Embed the cleaned words"). The plan's first reading, embedding the interpretation to fill the candidates, adds nothing once the terms name a category.

**Verified:** All on a fresh pgvector database:
- `tests/src/requests/guidance-messages.test.ts`: 21 of 21. Two mutations each failed it, then were reverted: `asHeard` bypassed, and the room fixed at ten.
- The database suite: 1,218 of 1,218.
- The privacy suite: 55 of 55. A phone put back into the embedded text on purpose made the demand part fail with three `model` findings, then was reverted.

Both suites ran before the review's fixes and again after them: 1,219 of 1,219 and 55 of 55. `services/api` unit tests: 313, `query.test.ts` 9 of them. Root typecheck and lint, copy lint, `format:check`, guard 3.

**Not verified:** This commit's `ci`. Real-model quality: the fake's vectors share words, and `MEANING_DISTANCE` is recalibrated in slice 7c (ADR-048).

**Decisions and questions:** ADR-063 (the coordinator's number, 23:40 UTC) records the founder's choice and departs from ai §6.2's "confirmed query": the words are embedded before the interpretation, and what they find is context, never a candidate. Its PR's card approves it.

**Next:** Both suites again, then push, `ci`, open the PR, the founder's card naming ADR-063, the coordinator's go.
