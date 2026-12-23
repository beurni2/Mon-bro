#### 2026-12-23 00:22 UTC · api · api/st2a-ci-overrides · PR none

**Did:** Merged `main` at `bdf4513` in, and recorded PR #288's merge and its runs. The journal keeps both sides. In `docs/LIMITATIONS.md`, `main`'s rows with this branch's own rewording of the 2026-12-21 row on `plist`: the union merge had kept three rows twice.

**Why:** PR #288 changed the same journal lines, and this branch's pull request opens on an up-to-date `main`. `log_numbers.py`, run on the union merge's own result, refuses two of the three doubled rows (`main`'s two rewordings on Workers AI) and not this branch's own, which the read of the logs after a merge (`docs/GITHUB.md`) found.

**Verified:** `python3 tools/ci/ci_steps_test.py` on the merged tree: 137 tests, 3 skipped without Postgres. `main` at `bdf4513`: `ci` 51201842151 and `deploy-dev` 51201842258 green (the probe included).

**Not verified:** `ci` on this commit.

**Decisions and questions:** None.

**Next:** Push; `ci`; the PR, under the freeze; the founder's card; the squash, once the evaluation's second run on `dev` has ended. Then the PR that puts both pins in `pnpm-workspace.yaml`.
