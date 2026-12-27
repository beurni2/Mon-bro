#### 2026-12-27 12:53 UTC · web · web/st6-shots-parts · PR #468

**Did:** Recorded this branch's pull request, #468, in the lane's state, its PR table and its audit row, and what the first run showed in ADR-074's update.

**Why:** `ci` (52109839216) and `web` (52109839594) were green on `fd55847`, so the pull request could open.

**Verified:** `web` 52109839594 (`fd55847`): 11 minutes 20 seconds, where the last whole run took 26; each of Studio's 982 tests and the site's 34 run once, and the same 1,730 and 144 screenshots by name, as run 52104702780 (`c2e40d5`) held. 244 of them differ in content, where two whole runs (52104702780 and 52105683677) differ by 249: the hour a page was read, a countdown. The three that differ only here were looked at: one second of a countdown, one edge's smoothing, and a page the older run had photographed half drawn. `log_numbers.py`, `ci_config_guard.py`, `journal_check.py --branch`.

**Not verified:** `ci` on this commit, which changes only the journal and ADR-074's update; a part that fails on GitHub, seen only in the tests.

**Decisions and questions:** ADR-074's update.

**Next:** `ci` green on this commit, then its approval and the merge, after PRs #465 and #467.
