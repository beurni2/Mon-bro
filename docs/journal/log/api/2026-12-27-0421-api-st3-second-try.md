#### 2026-12-27 04:21 UTC · api · api/st3-second-try · PR none

**Did:** The privacy matrix's longest part, the rows from `previewIntent`, cut in two at `previewReservation`: `tests/src/privacy/matrix-counter.test.ts`, `PARTS` in `matrix-part.ts`. `tests/vitest.privacy.config.ts` gives each part a worker. The test of the worlds' amounts goes through every part's share. PR #447's merge is recorded.

**Why:** that part took 755 of its 900 seconds in `ci` 52047525265, 357 in `ci` 52049955815, and Stage 6 adds rows after it. Its limit stays as it is.

**Verified:** the whole privacy step in the session with four parts: 68 passed, no finding. `matrix.test.ts` proves that the parts play every row once, in order.

**Not verified:** its time in `ci`, which this branch's first run tells.

**Decisions and questions:** the new part's Studio queues read the reports its own world planted, and those the other part's rows made only when it has played them before: both comments in `matrix.ts` say so. No row's checks changed.

**Next:** the branch's second commit, a silent model asked once more.
