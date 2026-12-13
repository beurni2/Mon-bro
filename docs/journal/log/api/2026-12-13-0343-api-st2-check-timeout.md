#### 2026-12-13 03:43 UTC · api · api/st2-check-timeout · PR none

**Did:** Gave `services/api/src/media/check.test.ts`'s test "refuses, before decoding, a progressive image or a WebP past its smaller budget, which a plain one passes" its own 60-second limit, in a branch of its own from `main` at `9abb5d0`. The journal's state carries PR #124's merge facts (as `api/st2-eligibility`'s first commit, `7792a2f`, wrote them) and names both open branches.
**Why:** The test encodes pictures of 5 200 by 5 200 and 4 500 by 4 500 pixels before it checks them, which passes Vitest's default 5 seconds on a loaded runner: `main`'s `ci` failed at `c3c7022` (run 49055978433) and the app lane's PR #125 at `b3385f8` twice (run 49060086011, 5 013 ms), with no API change. `ci` is required, so it can stop any lane. The same change sits in `7792a2f`, which would reach `main` only with slice 2c's part 2. The limit is the harness's for making the files, not a budget of the check, whose refusals the test still asserts.
**Verified:** `services/api` `vitest run src/media/check.test.ts` 10 of 10 on `7792a2f` (the same change); the journal guards.
**Not verified:** `ci` on this commit.
**Decisions and questions:** None.
**Next:** `ci`, the PR, the founder's card, the merge; then tell the app lane and the coordinator (journal section 1, Next 1).
