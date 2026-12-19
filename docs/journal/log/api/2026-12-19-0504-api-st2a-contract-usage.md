#### 2026-12-19 05:04 UTC · api · api/st2a-contract-usage · PR none

**Did:** Fixed or answered one fresh review of `273140f` (0 must-fix, 4 should-fix, 6 nits; section 4's row). `StudioAiUsage`'s figures are said in `app.ai_usage`'s terms: a cache answer is no call, `errors` and `policy_rejects` count calls, the latencies leave cache answers out, are by nearest rank and are absent with no call. `cache_share_basis_points` is absent wherever there was neither a language model's call nor a cache hit (the indexing, an embedding or speech model, a mode served by the test adapter alone, an empty period's `total`), so Studio tells "not applying" from 0 %. "Live" means every provider but `fake`; `to` is the answer's `server_time` for an open period; `AiUsagePeriod` names its days; a model's name is 1 to 120 characters, as 0037's column. The examples give the test adapter's latencies. The test can no longer pass for want of a case, checks unique rows and cache hits on language rows alone, and anchors the two descriptions. The state's ADR-061 line says approved; the progress file's Done lists PRs #203 to #215.

**Why:** The review's findings: an implementer could have counted cache answers as requests, and Studio couldn't tell a share of 0 % from one that doesn't apply.

**Verified:** `packages/contracts` vitest 1 610; `eslint packages/contracts`; `openapi.json` written again.

**Not verified:** As before, no route until slice 6.

**Decisions and questions:** S13's transcription minutes and error rates stay seconds and counts in the contract unless the web lane asks for them; asked through the coordinator.

**Next:** Root typecheck and lint, Studio's vitest and `api-shapes.test.ts`, push, `ci`, then the PR and the founder's card.
