#### 2026-12-22 06:19 UTC · api · api/st2a-overview-name · PR #269

**Did:** Opened PR #269 (the signed-in operator's own name in Studio's overview) and recorded its number, and PR #266's runs on `main` and `dev`.

**Why:** `docs/GITHUB.md`: the PR's number goes in the journal in a commit of its own.

**Verified:** `ci` 50985336378 and `web` 50985336472 green on `92df4cd`. On `main` at `9d38418`: `ci` 50984780759 and `deploy-dev` 50984780702 green, with migration 0045 applied on `dev`.

**Not verified:** On `dev`, until it's deployed.

**Decisions and questions:** None.

**Next:** `ci` on this commit; the founder's card; the coordinator's go; the squash. Then slice 7b, under the coordinator's freeze.
