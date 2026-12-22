#### 2026-12-22 23:02 UTC · api · api/st2a-live-answer · PR none

**Did:** `services/api/src/ai/workers-ai.ts` `answerIn` reads the live language model's answer in `choices[0].message.content`, then in `response`, and names a missing one by a code that says what the result held. `docs/plans/stage-2a-live.md` section 9 is the first run and this fix; `docs/LIMITATIONS.md` gains a row and corrects two. Records PR #283's merge.

**Why:** `ai-eval`'s first run on `dev` with the keys (51188814980, 22:40 UTC, `main` at `2bff73d`) stopped after 10 of 750 cases: eight calls succeeded without a `result.response`, two timed out at 8 seconds. Cloudflare's own client reads OpenAI's shape first.

**Verified:** The tests written first failed on the old code; `workers-ai.test.ts`, `language.test.ts` and `report.test.ts` (46), types and eslint pass. A fresh review sent 35 result shapes through the adapter: no must-fix, three should-fix and nits, all fixed. The search by meaning worked in the run: every published text and the ten cases' words were embedded.

**Not verified:** That the answer is in OpenAI's shape: an inference, since the run keeps no answer and only `dev`'s worker can call the model. The next run tells, by its codes if not.

**Decisions and questions:** None. Running the model's open weights in the session, to look for other surprises first, was refused by the session's own permission checks, so it wasn't done.

**Next:** Push; `ci`; the PR; the founder's card; the squash. Then the second run, with every lane's merges paused.
