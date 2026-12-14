#### 2026-12-14 16:26 UTC · app · app/st2-count-limit · PR none

**Did:** Fixed the fresh review of `aed487b` (one must-fix, one should-fix, five nits). `apps/mobile/src/api/requests.ts` `countsKept` now also returns `until`, when the oldest kept count leaves the 10-minute window. `src/requests/FindFlow.tsx`: B05 measures the window up to that time too (`aged`), so a kept count goes once its read is 10 minutes old while B05 stays open; draws no kept count while a read is under way; counts the server's wait from the refusal (`waitEnds`); reads at the wait's end only while B05 is shown and no read is under way. The cast is `Fetched`. Five tests in `tests/find.test.tsx` and `until` in `tests/counts-kept.test.ts`. The plan's "After the review" in `docs/plans/stage-2-app-requests.md`. The journal's next steps take the api lane's readings of 16:24 UTC (its PR #148 on `dev`).

**Why:** A kept count could stand up to the window plus the wait (20 minutes) with B05 open, and back on B05 a count of any age was drawn while its read was under way: both broke the plan's 10 minutes and part 4a's "never as if current". The wait's read went on a B05 hidden under the composer, spending one of the 60 reads on a screen nobody sees. Counting the wait from the refusal exposed that a timer could fire during the read on return, and `refetch` would cancel it and send another; the idle gate stops that.

**Verified:** Each new test failed before its fix. Undoing each fix fails a test: the idle gate on kept counts, `aged`, its timer, the focus gate, the idle gate on the wait, the wait from the refusal, the wait timer's `clearTimeout`, `Math.min` for `until`. `CI=1 npx jest`: 1 354 tests in 48 suites, all passed; typecheck, ESLint and the copy lint clean.

**Not verified:** The limit on `dev` (61 reads in 10 minutes from one account). A sign-out during the wait isn't tested here; the guest gate draws and reads nothing for a guest.

**Decisions and questions:** Answered in the plan rather than changed: a new search, new zones or a visit during the wait each send a read the server refuses at once; the same words searched again read only the results; a phone clock set back keeps a count longer by as much.

**Next:** `ci` on this commit; the PR (assigned, watched); a journal-only commit with its number; `mergeable_state` and a trial merge; the founder's card.
