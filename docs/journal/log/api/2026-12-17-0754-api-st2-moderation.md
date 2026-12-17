#### 2026-12-17 07:54 UTC · api · api/st2-moderation · PR none

**Did:** Started slice 8's part 3 from `main` at `122bb8b`. Recorded PR #183's merge: squash-merged as `122bb8b` at 07:05 UTC at the founder's approved `1d25234`; on `main`, `ci` (run 49997626075) and `web` (49997625671) green, `app` (49997626180) still running; `deploy-dev` (49997625648) applied 0033, deployed the API and Studio and passed the probe 111 of 111, and its `deploy-site` ran out of time inside flyctl after the image was pushed (a new `docs/LIMITATIONS.md` row; not re-run, since PR #183 changed nothing of the site, which answers 200). ADR-058 marked approved with its update line; T24's first bullet names the account and its app sessions after the support case; FQ75 decided on its default (PR #183's card). Planned part 3 (`docs/plans/stage-2-support.md` sections 1 and 4): part 3 splits in two, S04's reported reviews and messages here (migration 0034), S05's reported requests in part 4 (`api/st2-request-moderation`, 0035); FQ91 added (what a branch reads of a review Studio hid).

**Why:** The journal records each merge in the next branch's first commit; the plan says what part 3 builds and tests before the build, and its split keeps each PR reviewable.

**Verified:** PR #183's merge, its head and the runs through `gh api`; the deploy-site job's log (`flyctl` printed "image found" at 07:23 UTC, then nothing until its 15-minute limit, `tools/ops/src/fly.ts` `DEPLOY_MS`); the journal checks, `ci_config_guard.py`, `log_numbers.py` and format.

**Not verified:** `main`'s `app` run on `122bb8b`, still running; which image the dev site runs after the timed-out deploy (the session can't reach Fly), though its code is the same either way.

**Decisions and questions:** FQ91, the coordinator's number (07:50 UTC): a hidden review reads, for its branch, marked hidden without the review's text; its author still reads their own. Part 3's design choices in the plan's section 4: a message's decision decides all its reports not yet decided; a review or message Studio hid takes no new report (STATE_CONFLICT); a thread's reports limited to 20 per account in ten minutes.

**Next:** Migration 0034 and the five operations with their tests and matrix rows (the plan's section 4), then three fresh reviews; PR #184 on the founder's card.
