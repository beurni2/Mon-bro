#### 2026-12-20 05:56 UTC · api · api/st2a-probe-vector · PR #228

**Did:** `main` at `5a61d21` (PR #227, the `node` job's 30 minutes) merged in as `b116f44`, the journal keeping both branches' facts. Opened PR #228 there (05:57 UTC), assigned to `beurni2`. This commit records its number in section 1 and section 4's row, and `main`'s runs on `5a61d21`: `ci` 50586946265 green, `deploy-dev` 50586946254 running.

**Why:** The branch waited with no PR during PR #227's freeze, at the coordinator's word; the journal names each PR's number in the commit after it opens.

**Verified:** The journal guards, guard 1 and `format:check`. `ci` 50582484283 green on the build `65085b3`; on this commit, in the PR.

**Not verified:** `ci` on this head, running.

**Decisions and questions:** None.

**Next:** `ci` green; `mergeable_state` and a trial merge; the founder's card; tell the coordinator before merging. Once merged, read `deploy-dev`'s probe reading; then slice 3a under a freeze.
