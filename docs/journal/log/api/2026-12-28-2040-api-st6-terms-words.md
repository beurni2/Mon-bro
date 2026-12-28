#### 2026-12-28 20:40 UTC · api · api/st6-terms-words · PR none

**Did:** the first run of the evaluation with a plan's sentences on `dev` (`ai-eval` 52372882521, `main` at `31f5776`, 19:52 to 20:27 UTC, on the founder's yes of 19:32 UTC on its card), written in `docs/plans/stage-6-guided-terms.md` section 6. Then version 2 of the mode's instructions: a term said vaguely, or a refused warranty, is a fact without a number, so the server asks the shop for the rest, with a fourth example that leaves three terms to ask (`services/api/src/ai/prompts.ts`, `models.ts` `ACTIVE_PROMPTS`). The five sentences it was corrected from can't judge it, so twenty new ones, a family of their own in the report, will (`ai/eval/cases/plans.ts` `PLAN_VAGUE`).

**Why:** ai §18.1 and T69: a mode is served by a live model only once its evaluation meets its targets. This one missed three: 98.8 % of the terms for 99 %, 76.9 % of the vague ones asked for, for 95 %, and 97.8 % of valid answers for 99 %. It invented nothing.

**Verified:** in the session: every unit test under `services/api/src/ai` (1,125), `prompts.test.ts` (the examples read as the page's fields, and no case holds their words) and `eval/plans.test.ts` (each label against the server's own reading) among them; on Postgres `campaign-guidance.test.ts`, `ai-budget.test.ts`, `ai-usage.test.ts`, `evaluation.test.ts`, `evaluation-run.test.ts`; lint and types. A fresh reader checked the figures against the report and the instructions against the server: nine findings, all corrected, a pinned version left behind and a rule too wide among them.

**Not verified:** version 2 against a live model: a run costs about US$0.70, and each is the founder's own yes.

**Decisions and questions:** none new. FQ59, FQ62 and FQ93 apply.

**Next:** `ci`, the pull request, the founder's card and the coordinator's go. Then the first plan on `dev`, once the founder says it's published.
