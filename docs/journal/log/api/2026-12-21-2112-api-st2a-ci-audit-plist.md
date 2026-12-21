#### 2026-12-21 21:12 UTC · api · api/st2a-ci-audit-plist · PR none

**Did:** `pnpm-lock.yaml`: `simple-plist`'s `plist` from 3.1.1 to 5.2.2, and nothing else (its `base64-js` line goes with it). A row in `docs/LIMITATIONS.md` says why it is done there and how to do it again. The lane's state records PR #255's merge (`c52cd9d`) and its runs on `main`.

**Why:** The registry published GHSA-rwwr-mcmf-whxp (high, fixed in 5.0.1), so `ci`'s `audit` step fails on every branch and on `main` (first seen on PR #256, run 50895063101). The web lane suggested pnpm's `overrides`; `ci_steps.py` refuses that setting until a CI-configuration PR adds it (T58), and that PR's own `ci` would fail at `audit` on the old lockfile, with `main` requiring `ci`. The lockfile alone changes no check and unblocks every lane.

**Verified:** In the session, on Node 26.14.0 and pnpm 12.26.0: `python3 tools/ci/ci_steps.py audit` passes (0 critical, 0 high, 5 moderate); `pnpm install --frozen-lockfile` takes the lockfile, and in a scratch copy a plain `pnpm install` and a `pnpm add` of another package keep 5.2.2; `expo config --type introspect` and `expo prebuild --no-install --clean` for iOS and Android write the same files, byte for byte, with 3.1.1 and with 5.2.2; `simple-plist` writes the same XML and binary files with both and reads them the same, but for `<data>`, now a `Uint8Array` and not a `Buffer`, which nothing here reads through it; `xcode`'s `addDataModelDocument`, its one use of `simple-plist`, finds the same current version. `format:check`, `journal_check.py --branch` and `--all`, `ci_config_guard.py`, `log_numbers.py`.

**Not verified:** The iOS archive on the macOS runner (`app-release`): its input, the native project, is the same byte for byte. Node versions other than 26.14.0.

**Decisions and questions:** An exact 5.2.2 (15 December) and not 6.0.0, a new major published at 20:14 UTC today. The advisory isn't ignored and the audit isn't changed. `overrides` support in `ci_steps.py` waits as an ordinary follow-up, not urgent.

**Next:** `ci` on this commit; the PR; the founder's card; the coordinator's go; the squash; `main` green, then the coordinator lifts the freeze. The vocabulary branch's journal records the PR's number and merge.
