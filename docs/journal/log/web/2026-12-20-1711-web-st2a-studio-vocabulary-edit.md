#### 2026-12-20 17:11 UTC · web · web/st2a-studio-vocabulary-edit · PR none

**Did:** "Le terme a changé" now says which fields are kept: "Les champs que vous avez modifiés sont gardés, les autres reprennent le terme tel qu’il est maintenant." (`apps/studio/strings/studio.json` `vocabulary.form.save.changedNext`), since a change made meanwhile is laid under the fields the operator didn't touch; `e2e/vocabulary-terms.spec.ts` checks it. The journal records PR #226's merge (`d0152dd`, 16:55 UTC) and `main` merged in here (`78bc1d6`), and corrects the review's count: eleven of its twelve nits fixed, not nine (the log entry of 08:30 UTC counted nine), the one left answered in the state.

**Why:** The old words ("Vos champs sont gardés.") said every field stays as typed, which the rebase no longer does.

**Verified:** On `78bc1d6` (the merge with `main`), Studio's whole smoke suite after a fresh build, 454 of 454 (10.1 min), and Vitest 1,143; on this commit, the build and `e2e/vocabulary-terms.spec.ts` (10 of 10), the copy lint (0 findings), `format:check`, `journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py`.

**Not verified:** `ci`, `web` and `app` on this push; `dev`.

**Decisions and questions:** None.

**Next:** `ci` green, then open the PR, assign the founder, watch it, record its number, and post the card.
