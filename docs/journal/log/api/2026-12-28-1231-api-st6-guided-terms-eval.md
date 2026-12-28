#### 2026-12-28 12:31 UTC · api · api/st6-guided-terms-eval · PR none

**Did:** Stage 6's slice 10, part 2 (`docs/plans/stage-6-guided-terms.md` section 6): ninety-five synthetic sentences about a plan's terms in the evaluation (`services/api/src/ai/eval/cases/plans.ts`), read as on Wednesday 2 December 2026. `score.ts` counts each term, each one that must be asked for, and anything held that wasn't said; `report.ts` judges them in a table of their own. The search's time leaves them out, since they search nothing. The contract's words on the switch `ai_merchant_guidance` (`packages/contracts/src/schemas/studio.ts` `FeatureKey`) name a plan's terms too, as the web lane asked.

**Why:** ai §18.1 asks for seventy-five Offering Plans cases, and one language model serves every mode: a live one waits for this mode's evaluation too (T69).

**Verified:** in the session, on this tree: the AI's unit tests; `tests/src/requests/evaluation.test.ts` (a right reader gets every plan's sentence through the server's pipeline and database) and `evaluation-run.test.ts` (920 cases); lint and types. A fresh reader read every sentence: eight findings, all corrected.

**Not verified:** a live model: the run on `dev` is asked for apart.

**Decisions and questions:** none new. FQ62 and FQ93 apply.

**Next:** `ci`, the pull request, its merge on the founder's approval and the coordinator's go; then the run on `dev`, once the founder has said yes to its cost.
