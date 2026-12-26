#### 2026-12-26 20:11 UTC · api · api/st4-late-evidence · PR none

**Did:** corrected how the privacy tests draw what the partner held at a day's start (`tests/src/privacy/world.ts`, `plantDifferences`): what's left at the day's end has seven digits at least, not eight, and a draw that can't be found is an error, never a loop without an end.

**Why:** the last commit asked for eight digits. Each part of the matrix draws its amounts from its own share, whose two ends are about 13 000 000 apart for a part of three, so for many fees no other amount was 10 000 000 away: the part drew for ever. `ci` 51999599753 stopped its `privacy` job at the job's 20 minutes; every other job passed. Seven digits in a row are in no request's random id by chance (about one run in a million).

**Verified:** the stuck process was stopped at that line with Node's inspector: fee 51 114 534, part 2 of 3. For 1, 3, 4 and 8 parts, 300 fees each, at least 29 draws of a hundred are good. In the session, the three parts of the matrix each planted their world at once with the correction.

**Not verified:** the whole matrix on this commit: `ci`'s `privacy` job says it, and a run in the session goes on beside it.

**Decisions and questions:** None.

**Next:** `ci`, then the PR.
