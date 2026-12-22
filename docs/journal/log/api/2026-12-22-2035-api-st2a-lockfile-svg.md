#### 2026-12-22 20:35 UTC · api · api/st2a-lockfile-svg · PR none

**Did:** `pnpm-lock.yaml` takes `css-select` 7.0.0 under `react-native-svg`, with its own `domutils` 4.1.2 and `css-what` 8.1.0 (`docs/LIMITATIONS.md`, 2026-12-22, says how). Records PR #280's merge and its runs, and PR #283's.

**Why:** GHSA-42h4-gpjh-8xhf (`domutils`, high), published between 20:25 and 20:29 UTC, fails `ci`'s `audit` on every branch, so no lane can merge.

**Verified:** In the session: `python3 tools/ci/ci_steps.py audit` passes, 0 high in production; a plain `pnpm install` keeps the lockfile; `apps/mobile`'s types, `scripts/expo-go-check.mts` and `tests/screens.test.tsx` (1,202). A fresh review: no must-fix, no should-fix; the nine packages' hashes match npm's, with provenance; two nits, fixed. `main` at `0b55fee`: `ci` 51151836033 and `deploy-dev` 51151836140, green.

**Not verified:** The app's whole check and its bundles, which the app lane runs on the pushed branch.

**Decisions and questions:** No `package.json`, setting or check changes: the exception PR #257 made to `docs/GITHUB.md`'s rule on dependency changes. The PR's number goes in PR #283's next commit, so the three waiting lanes don't wait for a second `ci` run.

**Next:** Push; `ci`; the PR; the founder's card; the squash; `main`'s runs. Then PR #283.
