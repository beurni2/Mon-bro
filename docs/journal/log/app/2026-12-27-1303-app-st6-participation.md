#### 2026-12-27 13:03 UTC · app · app/st6-participation · PR none

**Did:** Accueil and « Bons plans » read the plans a buyer takes part in again every 30 seconds only when there are some (`apps/mobile/src/plans/PlansFlow.tsx` `useMyPlans`). `tests/mine.test.tsx` lists the new read among what Accueil asks at its opening, and `tests/participation.test.tsx` has a test for both cases.

**Why:** `ci`'s `mobile` job failed on 47eeccd03 (23 of 4,920 tests, in two files). `tests/moi.test.tsx` ran out of time because Accueil went on asking for someone who takes part in no plan, which would also cost each buyer's phone and data for nothing (T53). `tests/mine.test.tsx` keeps the exact list of Accueil's reads, and this slice adds one on purpose (B04 / Plan en cours).

**Verified:** Types, ESLint, Prettier and the copy lint clean; 95 tests of the three files it touches pass. The new test fails on the code as it was.

**Not verified:** The whole suite is `ci`'s. On `dev` or on a phone: as in the entry before.

**Decisions and questions:** None.

**Next:** `ci` on this commit, then the pull request.
