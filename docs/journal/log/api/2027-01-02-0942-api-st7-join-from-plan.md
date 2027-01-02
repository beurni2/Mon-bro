#### 2027-01-02 09:42 UTC · api · api/st7-join-from-plan · PR #637

**Did:** the privacy step is faster, and says so when it's too slow for what it checks. No commit of its parts waits for the disk (`synchronous_commit` off on their pool, `tests/src/privacy/matrix-part.ts`). The three cells that count on a place still waiting for its money first read that it does (`whilePaying`, `tests/src/privacy/matrix.ts`). `docs/LIMITATIONS.md` has what GitHub's machines did that morning.

**Why:** `main`'s `ci` 53274802902 (`09a6205`, a change to Studio alone) failed twice in the matrix's fourth part. The first try ran past its 15 minutes. The second came to the joined plan more than five minutes after planting it: the held piece was free again, as T35 says, so two pieces were left and the quote for two was right. The server sold nothing it didn't have. This branch already plays those rows first in a part of their own; the part's speed was what remained.

**Verified:** in a session, the plans' part: 212 s and 25,828 disk syncs before, 160 s and 905 after, with the same 40,594 commits; passed again with the last edits. With five minutes lost on purpose between the planting and the rows, it fails on the guard's own words. Types and lint. The whole step is `ci`'s, on this commit.

**Not verified:** how much GitHub's machines gain.

**Decisions and questions:** a fresh reader looked at this commit: nothing that must be fixed, one remark and three details (the table's row). What a commit shows other sessions, and every lock, stays the same.

**Next:** `ci`, then the founder's card at the new head. This pull request goes in first: it makes `main` green again, and brings PR #636 to `dev` with it.
