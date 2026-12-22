#### 2026-12-22 04:12 UTC · api · api/st2a-evaluation-run · PR none

**Did:** Stage 2A's slice 7a, part 2 (`docs/plans/stage-2a-evaluation.md` section 8). Migration 0045: `app.ai_evaluation` and `app.ai_evaluation_case`, and the job kind `ai.evaluate`. The worker reads the 750 cases five seconds at a time (`services/api/src/ai-evaluation.ts` `evaluateCases`); `ops ai-eval` (`tools/ops/src/ai-eval.ts`) asks for a run or takes one up (`--run`), waits, and writes `report.md` and `scores.json` (`services/api/src/ai/eval/report.ts`). The cases' search by meaning is now a message's own (`guidance-messages.ts` `meaningServed`, `queryVector`). Records PR #263's merge and runs.

**Why:** Gate B needs ai §18.1's figures from `dev`, called by the worker alone, which holds the model's key (ADR-047).

**Verified:** The evaluation's database tests 27 of 27, `services/api` 472, `tools/ops` 310, the types, the lint, the contract and the copy on this branch; the same code's whole database suite (1,373) and privacy suite (56) before part 1 merged, on part 1's code. Nineteen faults planted one at a time, each caught by a test; one needed its test first.

**Not verified:** A run on `dev`: no job asks for one before slice 7b, and both guidance switches are off there. Fly's own value of `FLY_IMAGE_REF`. Any live model.

**Decisions and questions:** ADR-065, proposed: the evaluation's run in T24's lock order. No new question.

**Next:** Push; `ci`; the PR; the founder's card. Then the viewer's own name on `getStudioOverview` (`api/st2a-overview-name`) and slice 7b.
