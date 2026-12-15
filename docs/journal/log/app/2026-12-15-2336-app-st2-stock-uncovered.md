#### 2026-12-15 23:36 UTC · app · app/st2-stock-uncovered · PR #166

**Did:** Recorded [PR #166](https://github.com/beurni2/Mon-bro/pull/166) (opened at 23:35 UTC on 2026-12-15 at `79afc73` after `ci` passed there, assigned to the founder, watched) in `docs/journal/app.md` (section 1 and the PR table) and `docs/progress/app.md`. Told the api thread its number and what M11 now accepts: `StockCounts.uncovered` a whole number above zero when present, on hand + uncovered = free + reserved + pooled, free stock 0 while any unit is missing; `StockMovement.uncovered_delta` any integer, never kept. No code changed.

**Why:** Each PR's number goes in the commit after it opens. The api lane merges its slice 5 part 2 only after this PR and asked for its number (its relay at 22:53 UTC on 2026-12-15).

**Verified:** `ci` 49672790207 passed on `79afc73`. On this commit: `pnpm run format:check`, `python3 tools/ci/journal_check.py --branch` and `--all`, `python3 tools/ci/log_numbers.py` and `python3 tools/ci/ci_config_guard.py` pass.

**Not verified:** The `app` run of `79afc73` (49672790178) was still running; its shots of `M11-stock-manquant` and `M11-historique-manquant` are not compared yet.

**Decisions and questions:** None.

**Next:** The shots of `79afc73` compared with the frames and put in PR #166's Evidence; `mergeable_state` and a trial merge with `main`; the founder's card at this head; once merged, the coordinator and the api lane told (its part 2 may merge then). Then PR #165's card (slice 6c); the second of the two to merge merges `main` in.
