#### 2026-12-17 09:11 UTC · api · api/st2-moderation · PR none

**Did:** Fixed or answered every finding of three fresh reviews of `d30e5cb` (general; privacy and security; concurrency), none a blocker. A branch's `respondToReview` retry, and its stored receipt, no longer hold the text of a review Studio hid since (`services/api/src/reviews.ts` `hiddenSince`; `services/api/src/studio-moderation.ts` `rewriteAnswers`, which also empties a hidden message's send receipt). `reportThreadMessage` asks the policy and reads the clock again after the message's lock (T1). The queues' cursor carries the report's group, so a report decided between two pages leaves the open ones in place (`afterCursor`, `cursorOf`). A message's decision writes an audit row per report it decides. Migration 0034's triggers take the message `FOR SHARE` and its unused index is gone. New tests: a hiding then a report and two decisions in turn, a report's clock after the lock, queue paging and bad cursors, 0034's positive control; the privacy world gains a message never reported. ADR-059 (the thread message in T24's order, after the offer) written, proposed; plan section 4.2 to 4.4 updated.

**Why:** The reviews found a hidden review's text still reachable by its branch through a retry (T13, FQ91), a report received at a time before the decision it waited on (T1), a cursor that skipped reports (T7's paging), and a lock T24 didn't name (ADR-057 asked part 3 to ask again).

**Verified:** On fresh databases: the DB suite (79 files, 1116 tests, 266 s); the privacy suite (5 files, 53 tests, 339 s); root typecheck and lint. The T1 test fails with the clock read before the lock (received 08:41:05 for 08:42:05) and passes with the fix.

**Not verified:** `ci` on this commit; `dev` (part 3 isn't merged).

**Decisions and questions:** ADR-059 (the coordinator's number, 08:45 UTC) proposed until the founder's card for part 3, with FQ91's default. Answered without change: FQ91 and the receipts' rewrite are proven in the DB suite, not the matrix (its sentinels are fixed per run); the storefront's cursor may name a review hidden since (part 1's); `createReview`'s retry keeps `hidden: false` after a hiding (its author reads the text either way).

**Next:** Push, `ci` green, open the PR, the journal-only commit with its number, then the founder's card naming FQ91's default and ADR-059.
