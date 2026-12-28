#### 2026-12-28 12:43 UTC · app · app/st6-guided-terms · PR none

**Did:** The points of a third fresh review, of the whole slice on `main`'s contract. A second sentence that undoes the first is joined rightly (`apps/mobile/src/pro/planSaid.ts` `fillOf`, `joinSaid`): after « tout payé d'avance », the deposit said before is no longer named; another end leaves the days to collect as they were, as the contract has it. The words' page is the form again once another branch was chosen (`src/pro/planGuide.ts`). Seven new tests in `tests/plan-said.test.ts` and `tests/plan-guide.test.tsx`.

**Why:** T67. The line above the fields said something other than what the pages held, in both cases, and the days a shop had said were lost. The page could wait for ever for an answer that no one would give.

**Verified:** 42 tests of the words and of the step pass here. The whole suite is `ci`'s. Each new guard's test fails with its guard taken out. Types, ESLint and Prettier pass.

**Not verified:** The live reading of a shop's sentence on `dev`, switched off there. The pictures: the `app` run follows the push.

**Decisions and questions:** Two small points are left as they are, with their reasons (the plan's "Review").

**Next:** `ci` on this branch, then its PR.
