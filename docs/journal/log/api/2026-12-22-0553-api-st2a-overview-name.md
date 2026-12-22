#### 2026-12-22 05:53 UTC · api · api/st2a-overview-name · PR none

**Did:** At the web lane's ask of 22 December, `getStudioOverview` gives the signed-in operator's own name, `viewer_display_name`, absent while the account has none (`docs/plans/stage-2a-contract.md`, the update of 22 December). The leak scanner's sentinels gain `exceptIn` (`tests/src/privacy/scanner.ts`), so that a staff member's planted name, which others may read elsewhere, is refused in the overview to all but its owner. Records PR #266's merge and its runs.

**Why:** Studio's frames show « <name> · <role> » and no answer gave the operator's own name; `listStudioStaff` is the admin's alone.

**Verified:** `pnpm run -s typecheck`, eslint, the contract check; `tests/src/identity/studio.test.ts` (19) and `apps/mobile/tests/api-shapes.test.ts` (37) on `main` at `9d38418`. With the next four parts together in the session, on part 2: 1,386 database tests and the privacy suite (57 tests, every role). Two fresh reviews, privacy included; the second found no must-fix.

**Not verified:** On `dev`, until it's deployed. Studio's header, which the web lane builds.

**Decisions and questions:** ADR-065 is recorded as approved. The field is optional, so no other lane's typed fixture breaks.

**Next:** Push; `ci`, `web` and `app`; the PR; the founder's card; the web lane told once it's on `dev`. Then slice 7b.
