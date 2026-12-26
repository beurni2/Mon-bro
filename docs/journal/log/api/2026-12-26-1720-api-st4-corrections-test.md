#### 2026-12-26 17:20 UTC · api · api/st4-corrections-test · PR none

**Did:** One line in `tests/src/money/corrections-again.test.ts`, « nothing at all of a refund that no statement has yet: its history says so once »: the partner's message about a second movement is heard before its record is asked again. Also records PR #429's merge (`b18f5f8`).

**Why:** the test failed `ci` 51979291200 on `main`, by chance. It gave the worker two messages due at the same instant, and the worker may take either first. When the record is asked and answers first, the partner has said « not received » at two moments, before and after the message, and the refund's history rightly has both. What the test is about is one answer that no longer has either of two movements: it must read as one step.

**Verified:** in the session, on `main` at `b18f5f8`:
- The test as it was, 80 times: 24 failures, each with that same history. With the line, 80 times: none.
- It still catches what it's for: with the rule of `services/api/src/money/reads.ts` that reads such an answer once taken out, it fails 40 times of 40.
- Six other tests of payments, refunds and cases that give the worker two messages at once were read: what each expects holds in either order.

**Not verified:** `ci` on this branch, and `main`'s failed job run again, both still to come at this commit.

**Decisions and questions:** The failed job of `main`'s `ci` was run again once, since its cause is known. The server is unchanged: a fresh reader followed the failing order through it and found each step right, and nothing of it reaches the buyer.

**Next:** `ci`, the PR and its merge; `main`'s `ci`, `migrate` and `deploy-api`, which put 0072 on `dev`; then `api/st4-case-corrections`.
