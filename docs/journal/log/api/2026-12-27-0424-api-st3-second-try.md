#### 2026-12-27 04:24 UTC · api · api/st3-second-try · PR none

**Did:** A call to the language model has 4 seconds instead of 8, and a message's first silent call is made once more, the same (`services/api/src/guidance-messages.ts` `readWords`, `services/api/src/ai/language.ts` `MODEL_TIMEOUT_MS`): a repair's silence counts, so a message never makes more than three calls. A second silence, or a failure the provider answers, ends as before: what stands of the first answer, or AI_UNAVAILABLE. Each call's usage is counted. The evaluation's report says how many calls stayed silent, those a second try then answered included (`ai/eval/score.ts` `silent`, `ai/eval/report.ts`). The plans that stated the old rule say the new one.

**Why:** of the 846 calls of the run of 2026-12-26, 5 never answered and 4 took more than 4 seconds, while 95 of 100 sentences are read in 2; two of the 75 sentences of Le Prix du Jour were lost to it (`docs/plans/stage-3-price-evaluation.md` section 8). ai §15.3 refuses repeated retry loops: this is one try, once.

**Verified:** `guidance-messages`, `offer-guidance`, `evaluation` and `evaluation-run` in `tests/src/requests/`; the API's unit tests; types and lint. A fresh reviewer found nothing serious in the branch and seven points, each corrected: a worker for each part of the matrix; the silent calls the report didn't count; a test that would have passed without the change; the amounts' shares tested at three parts; statements in comments and plans that had become false.

**Not verified:** on the live model: the next run on `dev` tells how many of its silences a second try answers.

**Decisions and questions:** none. The longest a message waits for the model goes from 16 seconds to 12.

**Next:** its pull request and the founder's card.
