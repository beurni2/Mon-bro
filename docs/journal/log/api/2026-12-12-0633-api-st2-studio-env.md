#### 2026-12-12 06:33 UTC · api · api/st2-studio-env · PR #121

**Did:** Opened [PR #121](https://github.com/beurni2/Mon-bro/pull/121) for Studio's `dev` setting `SUPABASE_URL` and assigned it to `beurni2`; this journal-only commit records its number in section 1, section 4's row and the progress file.

**Why:** The PR loop (`docs/GITHUB.md`): the PR's number goes in the journal before the founder's card.

**Verified:** `ci` green on `9a6ae0c` (run 48941083555) before opening; `journal_check.py --branch` and `--all`, `ci_config_guard.py`, `log_numbers.py` and prettier on `docs` pass on this commit.

**Not verified:** `ci` on this commit (running); Studio's CSP using the setting (the web lane's PR).

**Decisions and questions:** None.

**Next:** `ci` here; `mergeable_state` and a trial merge with `main`; the founder's card at this head; the merge, `deploy-dev`, then tell the web lane with the review's should-fix.
