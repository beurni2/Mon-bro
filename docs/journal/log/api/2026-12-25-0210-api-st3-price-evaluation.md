#### 2026-12-25 02:10 UTC · api · api/st3-price-evaluation · PR none

**Did:** Stage 3's slice 11, its evaluation (`docs/plans/stage-3-price-evaluation.md`): ai §18.1's 75 sentences of standardized packs (`services/api/src/ai/eval/cases/prices.ts`), so 825 in all. The run follows the cases' packs inside a transaction undone at its end (`eval/run.ts` `following`, `ai-evaluation.ts` `undoing`); the labels, scores and report take the mode's name, detail and size (`eval/case.ts`, `score.ts`, `report.ts`); the cases are left out while `ai_price_guidance` is off (T69). A size quoted by its figures alone is read with the unit right after them (`ai/validate.ts` `packSizeSaid`). Recorded the merge of PR #360.

**Why:** the founder sees how well a model reads this search before a real buyer's words reach one (ai §18; FQ22, FQ93).

**Verified:** `services/api/src/ai/eval/*.test.ts`, `ai/daily.test.ts`, `tests/src/requests/evaluation.test.ts` (two perfect readers, the whole message quoted, the figures alone), `evaluation-run.test.ts` (nothing kept; the switch off, and turned off among them); the evaluation, its run, this search and Trouve-moi ça's guidance on Postgres, 98 of 98; the AI's own unit tests, 493 of 493; the contract's own, 1,881. 27 faults put in one at a time, all caught. One fresh review, seven findings, each fixed with its test.

**Not verified:** the live model's own figures: they need a run on `dev` with the switch open.

**Decisions and questions:** none new. `tools/ci/ai_eval_steps.py`'s comment says 750 until a CI pull request.

**Next:** `ci`, the PR, its approval, the squash; the founder opens the switch in Studio, then `ops ai-eval` during a merge pause, and its figures to the founder.
