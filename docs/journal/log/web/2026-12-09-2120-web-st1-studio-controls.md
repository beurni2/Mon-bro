#### 2026-12-09 21:20 UTC · web · web/st1-studio-controls · PR none
**Did:** Merged `main` at `5145699` (ADR-037's move, PR #52) into slice 4 and ported this lane's journal with `python3 tools/ci/journal_port.py`: the branch's three entries moved to `docs/journal/log/web/`; its state, its S14 audit rows (T1, T13, T44, T54, ux §27, this lane's part only) and PR #46's merged row carried into `docs/journal/web.md`; its progress into `docs/progress/web.md`. `docs/JOURNAL.md` and `docs/PROGRESS.md` are `main`'s; the inventory takes `main`'s **Counts** line and keeps the S14 rows, including the new "S14 / Déjà en place".
**Why:** the coordinator lifted the freeze at 21:15 UTC with ADR-037's rules: a branch from before the split ports its journal once, by this merge.
**Verified:** in the session: no conflict markers left; `python3 tools/ci/inventory_counts.py` reads the rows (336 states; web: 33 built, 10 built from components); `git diff HEAD^1` on DECISIONS, QUESTIONS and LIMITATIONS checked for doubled lines; `python3 tools/ci/journal_check.py --branch`.
**Not verified:** `ci` on this merge (next); `web` stops at its contact sheet until PR #53 merges.
**Decisions and questions:** None.
**Next:** PR #53's card and merge, then `main` merged in again, `ci` and `web` green, and slice 4's PR (the state's "Next, in order").
