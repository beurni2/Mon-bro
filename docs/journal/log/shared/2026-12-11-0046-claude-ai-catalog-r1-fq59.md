#### 2026-12-11 00:46 UTC · shared · claude/ai-catalog-r1-fq59 · PR none

**Did:** Fixed the fresh review's findings on this branch. The previous entry said it changed FQ59's lines in the hub's 0.6 and 0.7; both changes were in 0.7, and 0.6's line ("the provider waits for the founder's explicit yes") was left: now rewritten. T8's budget path to the model now reads "approved for that data", a real buyer's words only after counsel (FQ22); T63 adds "the founder's own included"; `docs/TECH-DESIGN.md` section 6's provider line gains the `dev`-and-synthetic scope; FQ59's answer cites the thread's 00:39 UTC message that told the founder how the yes was read. Findings in section 4's row.
**Why:** The review; T8, T63, FQ22.
**Verified:** `grep -rn "waits for\|once approved\|not approved" CLAUDE.md docs/INVARIANTS.md docs/TECH-DESIGN.md docs/JOURNAL.md` (section 0) shows no line left saying the provider waits; `python3 tools/ci/log_numbers.py`; `python3 tools/ci/journal_check.py --branch`.
**Not verified:** `ci` on this push.
**Decisions and questions:** None.
**Next:** `ci` green, open the PR, the founder's card.
