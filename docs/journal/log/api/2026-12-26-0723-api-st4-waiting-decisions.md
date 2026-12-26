#### 2026-12-26 07:23 UTC · api · api/st4-waiting-decisions · PR none

**Did:** The privacy matrix's made-up world draws a sum again when it would hold another planted value: a planted code, as before, or now a planted phone number (`tests/src/privacy/world.ts` `readsAsAnother`, used at the four places that show a total or a difference of two planted sums). One test in `harness.test.ts`.

**Why:** `ci` 51913470948 on `ab3aa6e` failed in `privacy` alone: one shop's planted business number (`00` and six digits) « is in the body » of the five answers that show the difference between what one payment took and its final price. No answer holds a phone. That difference is worked out from two drawn sums, and nothing kept it from holding `00` and six digits (611 234 512 less 11 111 111 is 600 123 401), so once in about a thousand runs it held the last eight digits of a planted number. Every sum drawn whole already avoids it: its digits are 1 to 5.

**Verified:** `harness.test.ts` (its new test, and every planted fault still caught), eslint, prettier, the type check of `tests`. The scanner, its whitelists and the matrix's rows don't change.

**Not verified:** The number itself isn't in the log, so the cause is read from the five answers and the sums they show, not from the value. The matrix plays whole in `ci` on this commit.

**Decisions and questions:** None.

**Next:** `ci` on this commit, then the pull request.
