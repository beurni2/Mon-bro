#### 2026-12-12 06:20 UTC · api · api/st2-studio-env · PR none

**Did:** Fixed the fresh review's nits on `7f3b649`: `infra/studio/fly.toml`'s comment now calls `SUPABASE_URL` the project's public address (its Storage host among others), says Studio's CSP will allow its Storage paths (no Studio code reads it yet), and states T15 as "the browser's only write to Supabase is its upload to the URL the API signed; it reads only at URLs the API issued"; the T57 audit row names `web/st2-studio-photos` as planned; `docs/progress/api.md` says "its first commit". Recorded the review (section 1, section 4's row).
**Why:** The review (no blocker; 1 should-fix for the web lane, 5 nits) asked for them.
**Verified:** `tools/ops` `src/deploy-files.test.ts` 40 of 40 (unchanged code); the reviewer's planted mutations (the line removed, another project's ref, a trailing slash, `http://`, an extra key) each failed Studio's test, in its scratch clone.
**Not verified:** Studio on `dev` with the setting (after the merge, with the web lane's code).
**Decisions and questions:** The review's should-fix is the web lane's: Studio's CSP should allow only `SUPABASE_URL`'s Storage paths (as `apps/site/src/config.ts` `storagePrefix` does), and Studio must keep starting without the setting, since `tools/ops/src/web-image.ts`'s image check runs it with test values only. Passed to the web lane when this merges.
**Next:** `ci` green; the PR, assigned to `beurni2`; the journal-only commit with its number; the founder's card.
