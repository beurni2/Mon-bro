#### 2026-12-17 19:22 UTC · api · api/st2-request-moderation · PR none

**Did:** Started slice 8's part 4 from `main` at `38851f6`. Recorded PR #187's merge: squash-merged as `38851f6` at 18:53 UTC at the founder's approved `c9b41ed`, after the app lane's PR #185 had deployed; on `main`, `ci` (run 50131453943) and `web` (50131453965) green, `app` (50131454004) running; `deploy-dev` (50131454008) applied 0034, deployed the API, Studio and the site, and passed the probe 111 of 111. ADR-059 marked approved with its update line; T24's first bullet names the thread message after the offer; FQ91 decided on its default (PR #187's card). Planned part 4 (`docs/plans/stage-2-support.md` section 5): migration 0035, the five operations on reported requests, a removed request's reservations kept through their handover and cancellations, reportIntent's limit and its request held.

**Why:** Part 4 is slice 8's last: S05's reported requests, which the web lane built on the mock.

**Verified:** On `dev` after the merge: the five part 3 routes answer 401 UNAUTHENTICATED without a session (served, not planned). Docs only otherwise.

**Not verified:** Part 4 isn't built yet.

**Decisions and questions:** No new question: FQ69 and FQ74's defaults stand and the contract already says what a removal does. Two readings chosen in the plan: a removal's "open offers" are those their branches read `sent` or `to_reconfirm`, and its kept reservations those still held; a removal is final.

**Next:** Part 4's tests first, then the build (`docs/plans/stage-2-support.md` section 5.2).
