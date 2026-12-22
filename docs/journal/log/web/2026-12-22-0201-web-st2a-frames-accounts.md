#### 2026-12-22 02:01 UTC · web · web/st2a-frames-accounts · PR none

**Did:** Slice 6.4a of `docs/plans/stage-2a-web-frames.md` (its new section): handoff 4's part 8 F01 to F11, with R01 and R02, in `apps/studio`. "Accès {roles}" beside the environment's badge on every page's head and "{roles} · à la confirmation" above a decision's button (`app/(studio)/viewer-access.tsx`, `head.tsx`); the overview (`page.tsx`, `src/overview.ts`, `loading.tsx`); an account's pages (`litiges/comptes/[access]/account-read.tsx`, `request-flow.tsx`, `litiges/flow.tsx`); the cases' queue as cards (`litiges/dossiers/page.tsx`); its fixtures' dates (`e2e/case-fixtures.ts`). The plan's table splits part 8 in five (6.4a to 6.4e). Nine inventory rows `built`; S01 / Bureau, S02 / Proposition / échanges, S02 / Suggestion and S05 / Demandes note what changed.

**Why:** The founder's go on 20 December (23:42 UTC) for this lane's Studio screens from handoff 4. Every frame of parts 2, 7 and 8 draws the viewer's access in the head, kept as a difference until this part.

**Verified:** Studio typecheck, eslint, copy lint (0 findings), Vitest 1,166; a fresh build and the whole smoke suite once: 460 of 465, four tests that hadn't followed the change (`e2e/entries.spec.ts` twice, `e2e/forms.spec.ts`, `e2e/geography.spec.ts`), the fifth (`e2e/vocabulary.spec.ts`, the keyboard) while its build was being replaced. After the review's fixes and a fresh build, those four spec files, `e2e/support.spec.ts` and the queue's tests pass. The new screens beside their frames at 1280, and at 390, 320 and 390 at 200 %. `pnpm run format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`. A fresh review: nothing on privacy, roles or money; three findings on specs, five minor, all fixed.

**Not verified:** This push's `ci`, `web` (the whole suite) and `app`. On `dev`: S04's pages need the founder's signed-in check.

**Decisions and questions:** The kept differences are in the plan's section. The operator's name waits for the api lane's field on `getStudioOverview` (agreed at 01:33 UTC on 22 December). The coordinator puts the api lane's PR #260 before this lane's #261.

**Next:** This push's runs; PR #261 and slice 6.3e first, then `main` merged in here and this branch's PR.
