#### 2026-12-27 10:30 UTC · api · api/st6-payout-check · PR none

**Did:** merged `main` at `903e014` into the branch: the web lane's PR #461 (the public page of a Plan d'offre). Both add a row at the end of `docs/LIMITATIONS.md`, kept one after the other: GitHub doesn't read `merge=union` and saw a conflict.

**Why:** the pull request must merge as it is.

**Verified:** `ci` 52093738618 on the first commit, `dab04dc`. The merge brings no server code: `git diff 0854036 903e014` touches `apps/site`, `design/reference/INVENTORY.md`, the web lane's journal, `docs/LIMITATIONS.md` and `docs/QUESTIONS.md`.

**Not verified:** as the entry before.

**Decisions and questions:** None.

**Next:** `ci` on this commit, the pull request, its merge on the coordinator's go; then the contract's second part.
