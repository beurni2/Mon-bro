#### 2026-12-26 08:18 UTC · api · api/st4-waiting-decisions · PR none

**Did:** What a fresh review of `7e87066eb` found, words only.

- `tests/src/privacy/world.ts`: four comments said « no other planted value » where the code looks for numbers and codes, in its own process.
- `docs/LIMITATIONS.md`: a new row for the two chance matches that are left, and the row before it says which query needn't change.

**Why:** The entry of 08:10 is wrong on one point: the drawing that never ended ran outside any transaction. The other parts of the matrix waited for the turn it held (`matrix-part.ts`, an advisory lock).

**Verified:** The review read the queries and the drawing rules, and simulated the rules: no value is hidden from the scanner, the answers are the same. `harness.test.ts` again (31 tests), eslint, prettier, the type checks. No other test ran again: no code changed.

**Not verified:** Nothing on `dev`: it has one payment and no payout.

**Decisions and questions:** None.

**Next:** `ci` on this commit, then the pull request.
