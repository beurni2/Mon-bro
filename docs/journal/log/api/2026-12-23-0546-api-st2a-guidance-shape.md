#### 2026-12-23 05:46 UTC · api · api/st2a-guidance-shape · PR none

**Did:** In Trouve-moi ça and Mes produits the model now answers a list of facts, each with the user's own words that say it (`said`), what it's about, its value and, when it isn't a plain need, how (`wish`, `not`, `unknown`): response version 2, prompt version 3 (`services/api/src/ai/responses.ts`, `prompts.ts`). The server looks for each quote in the words, leaves out what nobody said, reads numbers, refusals, corrections, units and « je ne sais pas » in the user's words, decides itself what waits for a tap and what to ask, and after one repair uses what stands of the fuller answer (`ai/facts.ts`, `ai/validate.ts`, `guidance-messages.ts` `readWords`). ADR-069 written; T67's repair rule amended; `docs/plans/stage-2a-guidance-shape.md` holds the design.

**Why:** The evaluation's second run on `dev` (`docs/plans/stage-2a-live.md` section 10) read 40 answers of 750: the old form had a key for everything, the model filled them all, and one bad value lost the whole answer. The founder chose to fix what the AI is asked, then to test three models on the same sentences.

**Verified:** `services/api`'s unit tests, 583. On fresh Postgres: `evaluation.test.ts` and `evaluation-run.test.ts` 39, the guidance's five files 113, `ai-usage` and `ai-budget` 14, the privacy matrix's demand part and the scanner 26. An ideal reader gets every figure but six named cases; quoting the whole message loses three questions more, quoting figures alone nothing. More than 80 rules removed one at a time in a copy, each caught by a test. Three fresh reviews (34 findings, no privacy leak), all fixed.

**Not verified:** How a real model does with it: only the next run on `dev` says. `ci` on this commit.

**Decisions and questions:** ADR-069, proposed: it departs from ai §12.2's « then manual fallback » and ai §12.1's « mark uncertain values unknown », and amends T67; the founder decides it with the PR.

**Next:** Push, `ci`, the PR and its card. Then the evaluation over `@cf/ibm-granite/granite-4.0-h-micro`, `@cf/google/gemma-4-26b-a4b-it` and `@cf/mistralai/mistral-small-3.1-24b-instruct` on one sample, in its own PR.
