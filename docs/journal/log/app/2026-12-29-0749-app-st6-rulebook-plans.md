#### 2026-12-29 07:49 UTC · app · app/st6-rulebook-plans · PR none

**Did:** The fresh review of `0fd60b37b`, corrected. `docs/DESIGN-HANDOFF.md`: handoff 5 was never sent because the simplification changed the pages it asked for (ADR-067), not for Studio's redesign. `docs/INVARIANTS.md`: T4 says where a plan's collection hours are; T28 names the price of a plan that needs one buyer; T48 says where « 14 000 F » stands, on a card, the page and checkout's list of prices, and that the amount to pay now keeps « F CFA »; T49 keeps sunshine tied to Plans d'offre. `docs/QUESTIONS.md`: FQ7 says which mockup and what the shop's page keeps, FQ9 has a note and stays open. The inventory's KD1 and KD2 say what ADR-086 changed.

**Why:** A rule that says a little more or less than what was decided makes a page that was approved a violation, or lets another one through.

**Verified:** Each amount's form read in the code: `priceSaid` and `upfrontSaid` in `src/plans/planWords.ts`, `said` and `short` in `src/plans/joinWords.ts`.

**Not verified:** `main`'s runs on `843c9df6f`, still going.

**Decisions and questions:** The web lane is told that its share image still names the upfront amount, which the app's cards no longer do.

**Next:** `ci`, the PR, then the founder's approval at the head.
