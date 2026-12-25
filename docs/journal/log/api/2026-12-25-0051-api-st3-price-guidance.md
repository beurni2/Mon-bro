#### 2026-12-25 00:51 UTC · api · api/st3-price-guidance · PR none

**Did:** Stage 3's slice 11, its server (`docs/plans/stage-3-price-guidance.md` section 3): the seven operations of `daily_price_search` (`services/api/src/price-guidance.ts`), how its words are read (`ai/validate.ts` `validatedDaily`), merged and asked about (`ai/daily.ts`), its prompt and context (`ai/prompts.ts`). Migration 0057: the session's fourth mode with its zones, the switch `ai_price_guidance`, and nothing of the buyer's words kept once a search ends. `listDailyProducts`' `q` reads a pack's family too, and it says whether words and voice are served now (`searchServed`). T54 and T67 change words. `AiMode` and `FeatureKey` widened. Recorded the merge of PR #356.

**Why:** ai §8.1 (B10): a buyer finds the packs of Le Prix du Jour in their own words, with the shops' prices (T2, T67, T68).

**Verified:** `services/api/src/ai/daily.test.ts` (132 tests), `tests/src/requests/price-guidance.test.ts`, `tests/src/db/ai-sessions.test.ts`, the privacy matrix with this mode on the others' routes and theirs on its own; the search itself, the other guided searches, the prices, the alerts, the switches and the budget on Postgres, 295 of 295; the AI's own unit tests, 468 of 468; the matrix's own file, the scanner and the harness, 55 of 55. Faults put in one at a time: 130 of them, 73 in how the words are read and 57 in the server, and the tests caught every one. Speed: with 200 packs, 5,000 prices and 300 shops, a sentence takes the server 226 ms over 40 zones and 101 ms over 5, beside the model's own time; a tap 178 ms and 71 ms; the public list 117 to 125 ms (103 to 105 before). Three fresh reviews, each finding fixed with its test.

**Not verified:** the live model on these sentences: the evaluation's 75 cases are the next pull request. The switch is off on `dev`.

**Decisions and questions:** none new. T54's and T67's words need the founder's own approval.

**Next:** `ci`, the PR, its approval, the squash; then the 75 cases (`api/st3-price-evaluation`).
