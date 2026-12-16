#### 2026-12-16 03:04 UTC · app · app/st2-stock-handover · PR #168

**Did:** Recorded [PR #168](https://github.com/beurni2/Mon-bro/pull/168), opened at 03:03 UTC at `2405311` (`main` at `1f044f0`, PR #165, merged in at 02:46 UTC) after `ci` passed there (run 49704647406), assigned to the founder and watched; the api lane was told its number (it merges its slice 6 part 1 after this). Recorded `main`'s runs since PR #166 on the 6c block of `docs/journal/app.md` (`48f7141`, `e043d6d`, `1f044f0`), the founder's steps to try a conversation on `dev` (the project's files, `app/dev-tries/conversations-on-dev.md`, given at 02:50 UTC), the review's findings in PR #168's row, and the next steps.

**Why:** The journal records each PR's number in the commit after it opens; the api lane holds its handover until PR #168 merges.

**Verified:** `ci` 49704647406 passed on `2405311` (guards, tools, postgres, node). On `main` at `48f7141`: `ci` 49694420648 and `deploy-dev` 49694420655 passed. At `e043d6d`: `ci` 49700291120, `web` 49700290994 and `deploy-dev` 49700290967 passed. At `1f044f0`: `ci` 49704071519 passed; `app-preview` 49704090821 passed (`evidence` `main/1f044f0/app/expo-go.md`). `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py`, `ci_config_guard.py` pass. Nothing under `apps/` changed.

**Not verified:** `main`'s `app` runs on `48f7141` (49694420744) and `e043d6d` (49700291081) failed: Maestro lost its flows on GitHub's emulator (71 and 204 shots missing; the PRs' own runs at `8ff24fa` and `f1a575f` passed), not re-run since `main` had moved on. `deploy-dev` 49704071443 and `app` 49704071685 on `1f044f0`, and `app` 49704647214 on `2405311`, were still running.

**Decisions and questions:** None.

**Next:** The shots of `2405311` into PR #168's Evidence; `mergeable_state` and a trial merge; the founder's card; once merged, tell the api lane and the coordinator. Check `main`'s `app` run on `1f044f0`.
