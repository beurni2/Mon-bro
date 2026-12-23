#### 2026-12-22 22:34 UTC · api · api/st2a-ci-overrides · PR none

**Did:** Took `docs/plans/stage-2a-ci-overrides.md` and this branch's change to `docs/progress/api.md` out again. The plan goes in the PR's own Plan section, and the progress file is brought up to date by the next PR. Records PR #283's runs on `main`.

**Why:** `ci` 51182817970 on `de3442c` failed at guard 1 (`tools/ci/ci_config_guard.py`): a branch that changes CI configuration may change nothing else but `docs/DECISIONS.md`, `docs/LIMITATIONS.md` and the journal (T58). The guard was right; it reads commits only, and I had run it before committing.

**Verified:** `python3 tools/ci/ci_config_guard.py` after this commit; the first commit's every other job in `ci` was green (`node`, `postgres`, `tools`). `main` at `2bff73d`: `ci` 51182384504, `web` 51182384539 and `deploy-dev` 51182384408 green.

**Not verified:** `ci` on this commit.

**Decisions and questions:** None.

**Next:** Push; `ci`; the PR, under the freeze; the founder's card; the squash, once the evaluation's first run on `dev` has ended. Then the PR that puts both pins in `pnpm-workspace.yaml`.
