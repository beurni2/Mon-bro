#### 2026-12-23 04:03 UTC · web · web/st2a-redesign-plan · PR none

**Did:** After the merge of `main` at `df96a99` into this branch (the lane's state, PR table and progress file made true after both): `docs/plans/studio-redesign.md` says what the api lane agreed to build for the redesign and in which order (section 6, with a fourth ask, the support cases' cursor), and why the proposals' list keeps two filters, not the three the specification names (section 8).

**Why:** PR #289 (slice 6.7, Studio's sign-in) was squash-merged at the head the founder approved, `d3db83f`, as `df96a99` at 03:50 UTC on 2026-12-23, once the coordinator lifted the pause for the api lane's AI test on `dev`. This branch's PR was waiting for it.

**Verified:** `log_numbers.py`, `journal_check.py --branch` and `--all`, `ci_config_guard.py`. Before the merge of #289: `mergeable_state` clean and a clean trial merge on `5a07d7d`.

**Not verified:** `main`'s runs on `df96a99`, still running: `ci` (51241368991), `web` (51241368968), `deploy-dev` (51241369197), `app` (51241369073).

**Decisions and questions:** None new. ADR-066 is the founder's to approve with this PR.

**Next:** `ci` green on this branch, its PR and the founder's card; then slice 1 (`web/st2a-redesign-shell`) from the `main` that has the plan.
