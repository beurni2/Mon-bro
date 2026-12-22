#### 2026-12-22 02:01 UTC · api · api/st2a-ops-scripts · PR none

**Did:** Stage 2A's slice 7a, part 1 (`docs/plans/stage-2a-evaluation.md`). 750 synthetic cases for Trouve-moi ça and Mes produits, with their labels (`services/api/src/ai/eval/cases/`); a run of one through the guidance's own context, validation and merge (`run.ts`) and its scores (`score.ts`); `ops ai-keys` (`tools/ops/src/ai-keys.ts`), which no job runs yet. The numbers people write are read in one module, `services/api/src/ai/amounts.ts`. Guidance finds plurals, short words (« riz », « TCL ») and Mes produits' variants by their family's words (`guidance-messages.ts`, `ai/vocabulary.ts`). Records PR #260's merge and runs.

**Why:** ai §18.1's figures for Gate B need cases, a runner and a scorer before the live model (slice 7c). The cases showed the guidance itself losing what a right answer said; the privacy reviews showed amounts that would have reached the embedding model once a live one is on (T8). `dev` and `main` use the test adapter alone (FQ93), so none ever left.

**Verified:** Types, lint, format, the copy lint, the API's unit tests (463 of 463), the database tests this touches (219 of 219) and the privacy suite (56 of 56) pass on the final code, the last two on a fresh database each; the whole database suite passed before the last review's fixes (1,354 of 1,354) and runs again in `ci`. A right reading gets every figure on `db/seed/`'s catalog but for four cases named with their reason. Labels broken on purpose, a kind at a time, are caught as the plan's section 6 says.

**Not verified:** Any live model: these are test adapters' runs (ADR-047). `ops ai-keys` against Cloudflare: its tests use a fake server.

**Decisions and questions:** No new question. ADR-063's "model numbers stay" holds only for a number no price could be; the plan's section 7 says which.

**Next:** Push; `ci`; the PR; the founder's card. Then part 2: migration 0045, the worker's run on `dev`, `ops ai-eval`.
