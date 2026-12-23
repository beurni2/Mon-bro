#### 2026-12-23 17:25 UTC · api · api/st2a-instructions · PR none

**Did:** Recorded PR #308's merge, its runs and PR #305's on `main`; ADR-068's heading says approved, as the founder did with PR #308. Recorded the comparison of three language models on `dev` (`docs/plans/stage-2a-models.md` section 7; `aev_XfncxNS18lZ-yOGrdY2dMQ`). Corrected what the AI is asked in Trouve-moi ça and Mes produits, from what they missed (`docs/plans/stage-2a-other-details.md`): a fact may be an `OTHER`, a detail no key holds, and the server holds nothing of it; the category's, the budget's, the product's and the known terms' rules said more exactly; five examples more, from the invented catalog. A figure whose unit follows it is never a quantity or a budget (`services/api/src/ai/validate.ts` `onlyMeasured`). `SAMPLE` now starts from the ninth case.

**Why:** The founder chose « Fix, then test all three » (2026-12-23, 03:17 UTC) and wrote at 16:01 UTC that the test needn't wait for the evening. With nowhere to say « 5 litres » of an oil, the models gave 5 cans, or a key the oils don't have, which the server refused.

**Verified:** The comparison's report read on `evidence`: 75 sentences each, Mistral Small 3.1 answered 75, Gemma 4 72, Granite 74. In the session: the API's 597 unit tests; on fresh Postgres databases `requests/evaluation` 12 (the 750 cases, the ideal readers' figures unchanged), `evaluation-run` 29, `guidance-messages` and `guidance` 53, `product-guidance` and `offer-guidance` 38; types; twelve rules taken out one at a time, each caught by a test. One fresh review before this commit, its ten findings fixed or answered.

**Not verified:** `ci` on this commit; whether any model follows the new instructions, which only a run on `dev` shows.

**Decisions and questions:** ADR-069's update, for the founder with this PR. The founder's card of 17:06 UTC asks which model; either answer keeps this branch. The instructions were corrected from one tenth of the 750 sentences, so they're judged on another tenth, and the two runs aren't the same sentences read twice (T58). By our own count the day's two runs used some 11 400 of Cloudflare's 10 000 free neurons, and none was refused (`docs/LIMITATIONS.md`).

**Next:** Push, `ci`, the PR, the founder's card, the squash; then `ai-eval` from `main` once the free allowance is whole, at 00:00 UTC on 2026-12-24, with every lane's merges held.
