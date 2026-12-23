#### 2026-12-22 22:08 UTC · api · api/st2a-ci-overrides · PR none

**Did:** `tools/ci/ci_steps.py` accepts `overrides` in `pnpm-workspace.yaml`, in one form alone: one parent's dependency pinned to an exact release (`PINNED_CHILD`), never a dependency of our own packages (`own_names`), compared with pnpm's own reading (`pnpm_settings_problem`). `docs/plans/stage-2a-ci-overrides.md` is the plan. Records PR #283's merge.

**Why:** Two security fixes live in the lockfile alone, and any `pnpm add` undoes them (`docs/LIMITATIONS.md`, 2026-12-21 and 2026-12-22); every lane's `ci` then fails at `audit`.

**Verified:** `python3 tools/ci/ci_steps_test.py` (137, 3 of them skipped, which need Postgres). Eleven loosened copies of the rule each fail it. With both pins in the settings, the lockfile gains only its `overrides:` block, the frozen install passes, and `pnpm add` of another package keeps both fixes. A fresh review: one should-fix (a pin of our own package's dependency could make a step pass falsely) and smaller ones, all fixed.

**Not verified:** `ci` on this commit.

**Decisions and questions:** None new. T58: this accepts one more setting, so the PR and its card say what it can and can't do.

**Next:** Push; `ci`; the PR, under the freeze; the founder's card; the squash. Then the PR that puts both pins in `pnpm-workspace.yaml`.
