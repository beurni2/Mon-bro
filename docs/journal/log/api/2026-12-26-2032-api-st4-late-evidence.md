#### 2026-12-26 20:32 UTC · api · api/st4-late-evidence · PR none

**Did:** corrected a test that failed by chance (`tests/src/money/statement-random.test.ts`, "some lost, some late, some wrong"): when its eight made-up weeks haven't met every kind of case, other weeks follow, up to forty in all, until each has come. At a week's end, two people now look at each payment taken back twice instead of once, so more of them are settled.

**Why:** `ci` 52002603333 on the last commit failed on that line alone, of 1,610 tests in `database-2`: "borne: loss", no loss borne by Mon Bro in the eight weeks. A week is drawn from its number, but its ids are new each time, and what it comes across with them. No sum was wrong. The test came with PR #432, so `main` can fail on it too, until this is merged.

**Verified:** in the session, on fresh databases: before, two of three plays met one loss and the third none; since, two plays met four and three losses without going on, and with two weeks instead of eight, four more followed and met all eighteen. Nothing it asks of a week's money changed.

**Not verified:** the whole of `ci` on this commit, which runs next. `privacy` passed in 52002603333, so the last commit's correction holds.

**Decisions and questions:** None.

**Next:** `ci`, then the PR.
