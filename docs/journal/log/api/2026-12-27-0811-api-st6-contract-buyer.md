#### 2026-12-27 08:11 UTC · api · api/st6-contract-buyer · PR none

**Did:** merged `main` at `2c47f42` into the branch: PR #456, this lane's. Conflicts only in this lane's journal and progress files and in the state of `docs/journal/shared.md`, which were already written for both.

**Why:** #456 changes the contract too (`BranchAccess.check_state`), so the pull request shows this slice alone.

**Verified:** the contract's tests, types, lint and `openapi.json` on the merged tree.

**Not verified:** nothing serves the seven operations yet (`services/api/src/routes.ts` `PLANNED`).

**Decisions and questions:** None.

**Next:** `ci` on this commit, the pull request, the founder's card, the merge on the coordinator's go.
