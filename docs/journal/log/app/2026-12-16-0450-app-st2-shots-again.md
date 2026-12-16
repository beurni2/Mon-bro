#### 2026-12-16 04:50 UTC · app · app/st2-shots-again · PR #169

**Did:** Recorded `main` at `bd9666f` (PR #168, M11's handover) merged into `app/st2-shots-again` as `a1a361e`, where `docs/journal/app.md` met: PR #168's state and row kept and marked merged, PR #169's kept. Recorded this branch's own `app` run on `f8dec79` (49713047069), which passed, and corrected two open times this file had a minute late: PR #168 opened at 03:02 UTC, PR #169 at 04:06 UTC.

**Why:** PR #169 merges after PR #168, which the api lane waited on; the second of two open PRs merges `main` in, then gets its own card.

**Verified:** The `app` run on `f8dec79` passed: its log shows Maestro's driver dropping out at the 320-point display with 143 of 284 states unshot and at 390 points and 200 % with 32, each display's second flow shooting the rest, its shots on `evidence` under `app/st2-shots-again/f8dec79/app/`. `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch`, `ci_config_guard.py` and `log_numbers.py` pass on the merge and on this commit. Nothing outside the journal changed in this commit.

**Not verified:** A third flow on a real run: this run's dropouts each left a second flow that held, so the tests in `tools/ci/app_steps_test.py` remain the proof of the loop past it. `ci` and `app` on `a1a361e` were running.

**Decisions and questions:** None.

**Next:** `ci` on this commit, `mergeable_state` and a trial merge, the founder's card; once merged, `main`'s first `app` run, with PR #168's `M11-historique-bas`.
