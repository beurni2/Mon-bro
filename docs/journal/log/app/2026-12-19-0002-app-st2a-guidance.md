#### 2026-12-19 00:02 UTC · app · app/st2a-guidance · PR none

**Did:** Recorded PR #209 (handoff 4's brief), squash-merged as `2b57b1d` at 22:36 UTC on 2026-12-18 at the founder's card and the coordinator's go; `main`'s `ci` 50403067225, `app` 50403067234 and `deploy-dev` 50403067276 passed on it. Started Stage 2A slice 3, `app/st2a-guidance`, from `main` at `f6c85eb` (the api lane's PR #211, the guidance contract, and the web lane's PR #210). Wrote its plan, `docs/plans/stage-2a-app-guidance.md`, and built guided composing in B05 to B07 on the fake API:
- `src/api/guidance.ts` (the five guidance operations) and `isIntentGuidance` in `src/api/shapes.ts`, with AI_UNAVAILABLE and SESSION_EXPIRED among the refusals (`src/api/failures.ts`);
- `src/requests/guided.ts` (`stepOf`, `rowsOf`, `confirmOf`, `clearOf`, `composedOf`), `src/screens/Guided.tsx` and `useGuide` in `src/requests/FindFlow.tsx`;
- the draft keeps the session's id and version and up to 500 characters of words (`src/requests/draft.ts`); B06's answers keep their source (`src/requests/terms.ts`); `createIntent` sends `guidance_id`; « Supprimer le brouillon » discards the session;
- `strings/buyer.json`'s `guide` block; ten Lab states; the nine B05 rows' Notes in `design/reference/INVENTORY.md`, still `requested 4`.

**Why:** The coordinator relayed at 23:18 UTC on 2026-12-18 that PR #211 merged and slice 3 may start (`docs/plans/stage-2a-app.md` section 3). The plan's section 2 says how each spec rule lands (ai §4, §5, §12, §13; T8, T17, T54, T66 to T69).

**Verified:**
- `pnpm exec jest --ci` in `apps/mobile`: 71 suites, 2,075 tests pass, among them `tests/guided.test.tsx` (24), `tests/guided-terms.test.ts` (13), the guard against every guidance example of the contract and the Lab's ten states.
- `tsc --noEmit`, ESLint on `apps/mobile`, `pnpm run lint:copy`, `pnpm run format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`.

**Not verified:** `ci` and the `app` workflow's shots on this commit; a fresh review. On `dev` the guidance routes answer NOT_FOUND until the api lane's Stage 2A slice 2, so B05 shows Guidage indisponible there.

**Decisions and questions:** The session opens with B05, not at the first search key, so the words go in one call. `tests/mine.test.tsx`'s Home test now lists B05's own session (still no price, plan or count read, T66). Corriger l'extraction confirms or removes a value; changing one is B06's, as handoff 4's part 1 question 1 asks.

**Next:** A fresh subagent's review and its fixes, `ci` and the shots, the PR and the founder's card; ask the coordinator before merging.
