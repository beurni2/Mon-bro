#### 2026-12-28 23:43 UTC · web · web/st6-forge-update · PR none

**Did:** `pnpm-lock.yaml` takes `node-forge` 1.5.0 in place of 1.4.4 (`pnpm update -r --lockfile-only --depth Infinity node-forge`), in its two places, `@expo/cli` 58.1.23 and `@expo/code-signing-certificates` 0.0.7. A row in `docs/LIMITATIONS.md` says it, and what stays. Recorded the merge of PR #542: 2026-12-28 at 23:24 UTC, `65b3235bd`, at `960f71dc7`, on the founder's card of 23:19 UTC.

**Why:** npm published two high advisories on `node-forge` after PR #542's `ci` had passed (GHSA-9qhm-wq3j-j774, GHSA-q5xr-2c22-5qfr). `ci`'s `audit` step refuses any high one in the production dependencies, so `main`'s `ci` failed (52407981126, job `node`), nothing was deployed, and every branch's `ci` would fail the same way.

**Verified:** `python3 tools/ci/ci_steps.py audit`: passed, 0 critical and 0 high in production (2 moderate, `minimatch`). `pnpm install --frozen-lockfile` agrees with the lockfile. A fresh read found nothing against it: only these five lines move; 1.5.0 is the first release that answers both; its package has the same publisher, no dependency and no install script, and its `lib/` is its source's on GitHub; Expo's certificate functions (a key pair, a certificate, its request and its signing) give on 1.5.0 what they give on 1.4.4.

**Not verified:** `expo run:ios`, the one command that reads a certificate with it, which needs a Mac and which no workflow runs. PR #542 on `dev`: it isn't deployed yet.

**Decisions and questions:** None. EAS CLI's own lockfile (`tools/ci/eas-cli/package-lock.json`) still holds `node-forge` 1.4.3, which it asks for exactly: a CI-configuration PR's (T58), as `plist`'s there (`docs/LIMITATIONS.md`, 2026-12-21).

**Next:** `ci` green, the PR opened, the founder's approval at its head, the squash; then `main`'s `ci` and `deploy-dev` followed to their end.
