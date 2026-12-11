#### 2026-12-11 00:25 UTC · shared · claude/ai-catalog-r1-rulebook · PR #84

**Did:** Merged `main` at `f1a1478` (the api lane's PR #83, which names any `.gitattributes` and guard 3 where the documents name CI configuration) into PR #84, which GitHub showed as conflicting. One conflict, in `docs/MILESTONES.md` "Lanes": kept this PR's "the five sources" and PR #83's "any `.gitattributes`" in the same two lines. `docs/INVARIANTS.md` and `docs/TECH-DESIGN.md` merged on their own.
**Why:** `docs/MILESTONES.md`, "A branch behind `main`": merge only when the PR conflicts.
**Verified:** `git diff HEAD^1` of the three logs: nothing kept twice; `python3 tools/ci/log_numbers.py`: 49 ADRs, 69 FQs; `python3 tools/ci/journal_check.py --branch` after this commit.
**Not verified:** `ci` on the merge, read before the approval card.
**Decisions and questions:** None.
**Next:** When `ci` is green on this head, ask the founder to approve PR #84 at it.
