#### 2026-12-20 05:13 UTC · api · api/st2a-ci-node-timeout · PR none

**Did:** Recorded PR #224's merge (`21405b8`, 04:08 UTC on 2026-12-20; on `main`, `ci` 50579148516, `web` 50579148525, `deploy-dev` 50579148558 and `app` 50579148524 green, 0039 applied on `dev`, the probe 118 of 118). CI configuration alone (T58): `.github/workflows/ci.yml`'s `node` job gets `timeout-minutes: 30` instead of 20, like `postgres`, with a comment saying why; `tools/ci/deploy_dev_steps.py`'s note on `CI_POLLS` and `tools/ci/deploy_dev_steps_test.py` `CiFitsTheWaitTest`'s docstring say a run now takes 13 to 20 minutes. A fresh review's findings are fixed (section 4's row).

**Why:** At the coordinator's ask (2026-12-20 04:58 UTC): the job took 19 min 34 s on `main` at `7cf980f`, and the web lane's PR #226 run at `a304bec` was cancelled at 20 min 01 s with every step passed.

**Verified:** `python3 tools/ci/ci_steps.py tools-tests`: every file passes but `journal_check_test.py`'s two blobless-checkout tests, which fail in this session only (a `file` transport refused). `deploy_dev_steps_test.py` 41 (`CiFitsTheWaitTest`: 30 and 5 minutes within 39 min 40 s); `ci_steps_test.py` 129; `yamllint` on `ci.yml`.

**Not verified:** The limit itself until `ci` runs on this branch.

**Decisions and questions:** 30 rather than a job of its own for `web-smoke`: it keeps one install and build, and fits `deploy-dev`'s wait. The web lane may weigh splitting it, or Studio's Playwright workers, if its smoke tests keep growing.

**Next:** The coordinator's freeze, push, `ci`, the PR and the founder's card; then `api/st2a-probe-vector`'s PR, then slice 3a.
