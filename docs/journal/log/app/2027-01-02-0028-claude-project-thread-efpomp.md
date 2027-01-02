#### 2027-01-02 00:28 UTC · app · claude/project-thread-efpomp · PR #623

**Did:** Took `main` in at `ce29d80a` (#622, #624, #625) and gave this branch's migration the number after 0118: `db/migrations/0119_zones_without_a_low_limit.sql`, with its first line and the comment of `tests/src/db/ai-sessions.test.ts`. The state, the PR's row and the progress name PR #623.

**Why:** `main` has 0117 and 0118 now, and migrations are numbered without a gap.

**Verified:** at `9d227a2`, before this merge: `ci` (run 53210609274), `web` (53210609298) and `app` (53210609284) passed. `app`'s first try lost one job to a broken download of the emulator's system image; that job passed when run again. The emulator's pictures of B03, B07 and B29 read at 390 points, 320 points and 200 % text: nothing cut, nothing under the button. After this merge: every package's type check, the contract (2,762 tests, `openapi:check`), 32 database test files (606 tests: geography, guidance sessions, the upgrade, requests, `me`, the authorization) with 0119 applied, 15 app suites (2,707 tests), the copy lint.

**Not verified:** the whole `ci` over this merge (it runs on the push); a phone; `dev`. Speed with more zones than 20: `docs/plans/stage-6-quick-lists.md`, section 3, has 20 zones at 144 ms (Les boutiques) and 150 ms (Le Prix du Jour) with 300 shops; 28 zones weren't timed.

**Decisions and questions:** None.

**Next:** `ci`, `app` and `web` on the push, the founder's card at that head, the squash-merge in the coordinator's slot, then `ops seed` with the claim on `dev`.
