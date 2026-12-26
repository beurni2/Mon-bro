#### 2026-12-26 11:17 UTC · api · api/st4-reconciliation · PR none

**Did:** corrected two tests of the privacy suite that chance alone could fail. `plantedCode` (`tests/src/privacy/world.ts`) never draws a sign-in code that's in the date of an instant of the run, as a list's `next_cursor` writes it. And « is in none drawn after it » (`tests/src/privacy/harness.test.ts`) expects it of the codes that are in a sum, no longer of every code that starts with 66.

**Why:** `ci` 51937224601 on `506713e` was green but for `privacy`, twice, each time by chance:

- First run: the matrix found « the sign-in code of a cell's staff member's number » in four pages of `listBranchBlockedSales` and `listBranchPayouts`. Their cursors begin with the date, 17982823… in microseconds, and the drawn code was among those digits. It's no leak: those lists are on `main` since #418, and the matrix passed whole on the second run.
- Second run: the other test. A sum that holds a code drawn before is drawn again, so some codes starting with 66 are in no sum, and one of them can rightly be drawn. Played 300 times apart, that test failed 11 % of the time, on every branch and on `main`.

**Verified:** in the session: the harness's 32 tests, three times; a new test plays 3,000 codes against two days of cursors, and fails when the correction is taken out. Types, lint and format.

**Not verified:** the last digits of a cursor can still hold a code, about one code and one cursor in 125 000 (`docs/LIMITATIONS.md`, 26 December).

**Decisions and questions:** None. Neither check finds less than before: the scanner is unchanged.

**Next:** `ci`, the PR and its merge; then `api/st4-give-back` (0071).
