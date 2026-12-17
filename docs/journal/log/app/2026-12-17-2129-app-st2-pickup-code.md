#### 2026-12-17 21:29 UTC · app · app/st2-pickup-code · PR #191

**Did:** Opened PR #191 for slice 8a (B23 · Mon retrait, the buyer's pickup code) at `4344d76`, assigned it to the founder and watched it; recorded its number in the lane's state, its PR table and progress.

**Why:** The PR loop (`docs/GITHUB.md`): the PR opens once `ci` passes on the last push, and its number goes in the journal.

**Verified:** `ci` 50158900005 passed on `4344d76` (node, tools, postgres, guards). `python3 tools/ci/journal_check.py --branch` and `--all`, `log_numbers.py`, `pnpm run format:check` on this commit.

**Not verified:** The `app` run on `4344d76` (50158900035), still shooting: B23's eleven states against F44 to F48 come next.

**Decisions and questions:** None.

**Next:** The `app` run's B23 shots against F44 to F48 (F44's HTML for `B23-avant-verification`) and B22 / Ma réservation, Mes réservations and Retrait du jour with « Voir mon retrait »; the PR's Evidence; `mergeable_state`, a trial merge with `main`, the founder's card.
