#### 2026-12-12 06:16 UTC · api · api/st2-studio-env · PR none

**Did:** At the web lane's ask (2026-12-12 06:14 UTC, its slice 3a, S02's Photothèque against PR #118), gave Studio's `dev` app the API's Storage host as a public setting: `infra/studio/fly.toml` `[env]` names `SUPABASE_URL` (the address `infra/api/fly.toml` and `infra/site/fly.toml` already name), its comment saying what Studio uses it for (its CSP's one Supabase origin, for the photo library's signed uploads and reads and its public squares; T15). `tools/ops/src/deploy-files.test.ts` allows `SUPABASE_URL` for Studio and checks every app's against `dev`'s pinned project ref (`tools/ci/ops_steps.py` `DEV_PROJECT_REF`), and Studio's and the site's against the API's. Journal section 1 carried from `api/st2-registrations` (PR #118's merge, recorded there) and rewritten for both branches.
**Why:** Without it Studio's `dev` app shows no library image and offers no upload, which blocks the web lane's `dev` check; opened alone so it doesn't wait for slice 2c, as PR #103 did for the site.
**Verified:** `tools/ops` `src/deploy-files.test.ts` 40 of 40 in the session; with Studio's `[env]` line removed, "sets only public settings from its allowlist, none with a secret's kind of name" fails for Studio. eslint and Prettier on the test.
**Not verified:** Studio on `dev` with the setting: that comes with this PR's merge (`deploy-dev` redeploys Studio) and the web lane's Studio code that reads it.
**Decisions and questions:** None.
**Next:** Push; `ci`; a fresh review; the PR, its card; on merge tell the web lane.
