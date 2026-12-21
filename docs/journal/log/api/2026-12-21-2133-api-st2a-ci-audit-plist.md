#### 2026-12-21 21:33 UTC · api · api/st2a-ci-audit-plist · PR #257

**Did:** Opened [PR #257](https://github.com/beurni2/Mon-bro/pull/257) and recorded its fresh review, with the wording it asked for: `docs/LIMITATIONS.md`'s row of 2026-12-21, the lane's state and the PR's row in section 4. Docs only; the lockfile is as reviewed.

**Why:** The review of `c8c562c` found no must-fix, 4 should-fix and 2 nits, none on the lockfile: (1) a range `>=5.0.1` still resolves to 5.2.2 today, since pnpm holds back a version that new, so the entry before this one gives the wrong reason for the exact pin (the pin stays); (2) `plist` 3.1.1 has no binary parser, so the advisory never reached anything here; (3) EAS CLI's own lockfile also pins 3.1.1, outside what `audit` reads; (4) the exception to `docs/GITHUB.md`'s `package.json` rule, the PR's row and this commit were missing; nits: `simple-plist` 1.4.0 asks for the same range, and `web` runs on `main` after the merge too.

**Verified:** (1) by the recipe with `>=5.0.1`, (2) by reading the 3.1.1 and 5.0.1 tarballs, (3) in `tools/ci/eas-cli/package-lock.json`. `ci` 50900577901 and `web` 50900578047 green on `c8c562c`, `audit` included. The app lane, in its own worktree at `c8c562c`: `expo prebuild` for both platforms, 57 files identical to `main`'s. `format:check`, `journal_check.py --branch` and `--all`, `ci_config_guard.py`, `log_numbers.py`.

**Not verified:** The iOS archive (`app-release`); `app` 50900577968 on `c8c562c` still running.

**Decisions and questions:** The lockfile-only change is a stated exception, for the founder to approve with the PR.

**Next:** `ci` on this commit; the founder's card; the coordinator's go; the squash; `main` green, then the freeze lifts. Then `api/st2a-studio-vocabulary`.
