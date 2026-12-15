#### 2026-12-15 22:00 UTC · api · api/st2-reservations · PR #164

**Did:** Recorded PR #164's number. Merged `main` in twice: as `52958b7` after the app lane's PR #162 (`apps/mobile` reads `StockMovement`'s `reserve`, `release` and source `reservation`), and as `f3753a5` after its PR #163 (a date-bound app test that failed on `main` since 08:00 UTC). Opened PR #164 at `f3753a5`, assigned to `beurni2`, the app lane told.

**Why:** the PR loop (`docs/GITHUB.md`); slice 5's typecheck waited on the app lane's PR #162.

**Verified:** root `pnpm run typecheck` and `pnpm run lint` clean on the merges; `ci` on `f3753a5` green (run 49654804055); `ci` on `52958b7` (49645176974) failed only at the app test PR #163 fixed, its `postgres` job (every DB test and the privacy matrix) green.

**Not verified:** `ci` on this commit; anything on `dev`.

**Decisions and questions:** None.

**Next:** `ci` on this commit; `mergeable_state` and a trial merge; the founder's card at this head.
