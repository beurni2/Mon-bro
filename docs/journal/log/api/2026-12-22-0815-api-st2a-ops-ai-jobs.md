#### 2026-12-22 08:15 UTC · api · api/st2a-ops-ai-jobs · PR none

**Did:** Stage 2A's slice 7b, CI configuration alone (T58), under the coordinator's freeze. `ops.yml` gains the script and job `ai-keys` (Cloudflare's two keys, checked and staged on `monbro-api-dev`). `ai-eval.yml`, new, runs `ops ai-eval` from `main` by hand: the wait for `dev`'s worker, an hour at most, in a group of its own so that no deploy waits with it; then a second job without a secret checks the two files and pushes them to `evidence` under `gates/gate-b/ai/<day>-<run id>/` (`tools/ci/ai_eval_steps.py`, on `web_evidence.py`'s `push`). `tools/ci/ops_steps.py`'s `SCRIPTS` says which workflow runs each script. Records PR #269's merge and its runs.

**Why:** Part 2 put the evaluation's run on `dev`, and nothing could ask for one (`docs/plans/stage-2a-evaluation.md` sections 6 and 8).

**Verified:** The CI tools' own tests, `ai_eval_steps` (9), `ops_steps` (57), `deploy_dev_steps` (41), `ci_steps` (134, 3 skipped here), `app_steps` (103) and `app_release_steps` (74), and `yamllint --strict .github`, on `main` at `38e6154`. A fresh review planted 22 faults: 17 caught, one more caught now, and four that can't happen on GitHub or that part 2's database tests hold.

**Not verified:** Either workflow on GitHub: both run only from `main`. The founder's two Cloudflare secrets aren't set yet.

**Decisions and questions:** None. `ai-eval` has its own workflow rather than a job in `ops.yml`, as section 9 of the plan leaves open.

**Next:** Push; `ci`; the PR; the founder's card; the squash; the freeze lifted. Then a first run of `ai-eval`, which may stop at once because both guidance switches are off, and slice 7c.
