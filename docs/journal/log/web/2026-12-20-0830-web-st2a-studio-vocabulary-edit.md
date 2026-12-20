#### 2026-12-20 08:30 UTC · web · web/st2a-studio-vocabulary-edit · PR none

**Did:** Slice 4, part b of `docs/plans/stage-2a-web.md`, on the mock: S02 / Vocabulaire's "Nouveau terme" (F20) and "Modifier" (F22's button, on F20's form), with F21's refusals at their fields. New `apps/studio/src/term-form.ts` (the categories offered, what was typed checked into the contract's StudioVocabularyTermInput, a change laid under the untouched fields, the phrase's holder) and `app/(studio)/catalogue/vocabulaire/term-steps.ts`, `term-actions.ts`, `term-form.tsx`, `nouveau/`, `[id]/modifier/`; the list's "Nouveau terme", the term's "Modifier" and "Terme créé" / "Terme enregistré"; `src/vocabulary.ts` picks a value's type, key and value; strings; `design/reference/INVENTORY.md` (F20's and F21's rows built with their differences, six new states). A fresh review's eight should-fix and nine of its twelve nits fixed (this lane's state, "A fresh review").

**Why:** The plan's slice 4, part b (ai §16.2, §17; ADR-041): Studio's operators add and correct the local words the request interpreter reads, each change kept with its reason (T54, T68).

**Verified:** In `apps/studio`: `pnpm run -s typecheck`; `tsc -p tsconfig.json --noEmit`; ESLint; the copy lint (0 findings); Vitest, 54 files, 1,104 tests; the build; the whole smoke suite before the review's fixes (437 passed), then `e2e/vocabulary-terms.spec.ts`, `e2e/vocabulary.spec.ts` and `e2e/geography.spec.ts` after them (53 passed); the screenshots read against F20 and F21. `format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`.

**Not verified:** `ci`, `web` and `app` on this push; `dev` (the api lane's slice 6 serves the vocabulary's routes); the whole smoke suite after the review's fixes (it runs again after `main` is merged in).

**Decisions and questions:** A change's form sends back what it started from, so a change made meanwhile replaces only the fields the operator left alone, as S02's shop types do; the phrase and what the term stands for (a value's category, attribute and value together) are the two units. A creation's receipt is taken by its kind: the API may keep the phrase in another form. A read at the form's version settles a change's doubt; only a version conflict right after it may be that change landing late. No new FQ or ADR.

**Next:** PR #226's merge once approved and the api lane's freeze lifts; then merge `main` in here, the whole smoke suite, and open this branch's PR.
