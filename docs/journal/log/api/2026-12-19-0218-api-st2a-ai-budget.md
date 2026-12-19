#### 2026-12-19 02:18 UTC · api · api/st2a-ai-budget · PR none

**Did:** Recorded PR #212's merge (`66d0b1f`) and `main`'s runs on it. Split slice 2 in three (`docs/plans/stage-2a-api.md` section 2's update of 19 December) and planned part 2 (`docs/plans/stage-2a-budget.md`). Built it: migration 0037's `app.ai_usage` (one append-only row per model call or cache answer: counts, versions, outcome and cost in whole micro-dollars, nothing said and nobody named) and `app.ai_budget_month` (one row per month in UTC, the spend only growing, each 50, 80 and 100 % crossing set once at the change that crossed it), and `app.ai_available(key, at)` with the month's stop; `services/api/src/ai/models.ts` and `budget.ts` (`recordUsage` under the month row's lock, taken last); `getStudioAiModels`, `getStudioAiBudget` and S01's `ai_spending` (`services/api/src/studio-ai.ts`); the projections, the scanner's lists (with a `studio.support` reading less S01's line), the privacy matrix's rows and a month past 80 % in its world. Wrote ADR-061 (proposed) and T24's bullet naming it. One fresh review: 0 must-fix, 3 should-fix, 10 nits, fixed or answered (section 4's row).

**Why:** The web lane's S14 needs both reads before the buyer's session (its PR #205, section 7), and part 3's every model call must charge a month and stop with it (ai §15.3, §17; FQ63, FQ95, FQ98; T69). The month's one row is every charge's, so its lock needs its place in T24's order (ADR-061, the coordinator's number).

**Verified:** On fresh databases: the DB suite 1 154 of 1 154; the privacy suite 55 of 55 (after the review's fixes; 54 of 54 before them). Root `pnpm run typecheck` and `pnpm run lint`; `services/api`'s unit tests 244 (`src/ai/budget.test.ts` 4 among them); Studio's vitest 970; `apps/mobile` `api-shapes.test.ts` 33; the copy lint, 0 findings. `main` at `66d0b1f`: `ci` 50422676749, `web` 50422676756, `app` 50422676685 and `deploy-dev` 50422676731 green (0036 applied, the probe 113 of 113).

**Not verified:** Nothing on `dev` until `deploy-dev` applies 0037 after the merge. Nothing calls `app.ai_available` or `recordUsage` outside tests until part 3.

**Decisions and questions:** The models and prompt versions are code, not a table (ADR-047's evaluation per change). Each environment counts its own spending; FQ63's split between `dev` and the pilot is a question for before `prod` runs. ADR-061 is the founder's to approve with this PR's card.

**Next:** Push, `ci`, the PR and the founder's card naming ADR-061.
