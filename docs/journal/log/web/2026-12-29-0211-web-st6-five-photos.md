#### 2026-12-29 02:11 UTC · web · web/st6-five-photos · PR none

**Did:** W01 and S06 read a Plan d'offre whose prices start at its minimum of buyers, with one price or more, as well as one that starts at one buyer (`apps/site/src/plan.ts` `stepsOf`, `isCounted`; `apps/studio/src/plans.ts` `pickPrices`). W01 writes such a first line « 10 à 19 acheteurs », says « Actuel » only once that many have paid, and leaves out of a plan with a single price the two sentences that promise a lower one. Unit and browser tests of both say their own amounts or read them from the contract's example, so a change of the examples' amounts leaves them true.

**Why:** After the founder's redesign of 2026-12-29, the api lane's next change (`api/st6-highest-price`) gives a plan's prices from its minimum: below it, a plan has none. Both pages would have refused such an answer and shown « Service indisponible » for the first plan on `dev`; they must take both shapes before it.

**Verified:** With today's contract and with the api lane's new one applied for the run: every unit test of the site (94) and Studio's plans; the site's 39 browser tests; S06's 12. A fresh read rebuilt every example in the new shape, in the six states: no wrong amount shown, no right answer refused; its two wording faults and the ladder that fits neither shape are corrected.

**Not verified:** `ci`; the new shape from the real server, which doesn't send it yet.

**Decisions and questions:** Left as it was: W01 doesn't notice an answer that lacks its next price. No price is false then; W01's redesign takes it up.

**Next:** `main` merged in, `ci` green, this branch's PR, the founder's approval at its head.
