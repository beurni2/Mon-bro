#### 2026-12-14 05:30 UTC · app · app/st2-pro-demandes-2 · PR none

**Did:** Moved slice 5 (M05) to this branch from `main` at `f5a5b76`. The four commits of `app/st2-pro-demandes` up to `d49f735` are cherry-picked unchanged (`git cherry-pick -x`), entries included. Then `10e1ca0`'s code: `src/ui/Card.tsx` `keepShortWords` joins a word of one letter to the next with a no-break space, and `Badge` uses Android's simple line breaking. `tests/badge.test.ts` is new, and F18's test in `tests/leads.test.tsx` checks the badge's words and strategy.

**Why:** `ad54963`'s shots (`app` run 49213902912) showed « À reconfirmer » still read « À » at 320 and 390 points and at 200 %; the other badges were whole. `10e1ca0` fixed it on `app/st2-pro-demandes`, but its log entry wrote the six fields as list items, which `tools/ci/journal_check.py --branch` refuses. A later commit may not change or delete a log file, and published history isn't rewritten, so that branch stops at `10e1ca0` and PR #145 closes unmerged. My pre-push chain piped the guard into `tail`, which hid its failure.

**Verified:** The cherry-picks applied cleanly onto `f5a5b76`. `CI=1 npx jest`: 1 342 tests in 47 suites, all passed, on `10e1ca0`'s code. Undoing either badge change fails F18's test. The guard was run without a pipe before this push.

**Not verified:** The fix on Android: this commit's `app` run shoots it.

**Decisions and questions:** None.

**Next:** `ci` on this commit; open the PR, close PR #145 with a comment; record the number; the shots of `M05-a-reconfirmer-bas`; the founder's card.
