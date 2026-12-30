#### 2026-12-30 23:01 UTC · app · app/st6-ws-advisory · PR none

**Did:** `pnpm-lock.yaml` takes `ws` 7.5.16 in place of 7.5.14 and 8.23.4 in place of 8.23.1, with `pnpm update -r --lockfile-only --depth Infinity ws`: nothing else moves, and every parent's range already takes them. The journal and the progress file record PR #585's merge (`f71b3ea5d`); `docs/LIMITATIONS.md` says that EAS CLI's own lockfile still holds an affected `ws`, which `audit` doesn't read.

**Why:** npm published two high security notices on `ws` on the evening of 30 December 2026 (GHSA-rx28-c24h-x234, GHSA-w7p6-25gg-jppr), after PR #585's `ci` had passed. `ci`'s `audit` refuses a high one in the production dependencies, so `main`'s `ci` 52855399417 failed there, every other job green, and `deploy-dev` 52855399440 deployed nothing. Every branch's `ci` fails the same way until this is in.

**Verified:** `python3 tools/ci/ci_steps.py audit` passes: no critical and no high in production, two moderate ones on `minimatch` as before. `pnpm install --frozen-lockfile` agrees with the lockfile. One fresh read by a subagent that hadn't seen the work: only `ws` moves; both hashes are the registry's; same publisher, no dependency and no install script; the code's changes are the two corrections and small handshake ones; the API, the site and Studio don't take `ws`, the app's tools alone do (Expo CLI, Metro, React Native's developer tools, jsdom in tests). The app's tests are left to this push's `ci`.

**Not verified:** Expo's development server on a phone with the new releases; that the app's bundle holds no `ws`, which the reading of its parents' code says and `ci`'s export doesn't check by name.

**Decisions and questions:** None.

**Next:** `ci` and `web` on this head, the PR, the founder's card, the merge, then `main`'s runs to their end.
