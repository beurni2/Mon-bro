#### 2026-12-29 02:23 UTC · app · app/st6-plans-redesign · PR none

**Did:** The Plans d'offre redrawn from the founder's two mockups of 29 December 2026 (`design/reference/screens/founder-plans-d-offre/`): one kind of card on Accueil, « Les bons plans » and a shop's page (`src/screens/PlanTile.tsx`); a plan's page around one large price and the way it falls (`Plan.tsx`, `PlanParts.tsx`); « Confirmer ma participation » (`Join.tsx`); « Ma participation », and a page of its own for a cancelled one, with its refund and no « Je participe »; the end from the same parts (`PlanOutcome.tsx`). The words are in `src/plans/planWords.ts` and `joinWords.ts`. A count or a price that changes comes in softly (`src/ui/Gently.tsx`). Five new Lab states. This entry also records PR #522's merge.

**Why:** the founder's message of 01:41 UTC on 29 December 2026: the pages looked « like a technical database interface », and a cancelled participation still offered « Je participe ». ADR-086; ux §10, §11, §13; T28, T30, T33, T34, T41, T48 to T51.

**Verified:** the app's whole suite passes in the session, 5,619 tests; types, ESLint, Prettier and the copy lint are clean; no string is left unused.

**Not verified:** The pictures: the `app` run of this push takes them. The server still sends a step from the first buyer, which the app leaves out (`api/st6-highest-price` corrects it). A phone, TalkBack and VoiceOver.

**Decisions and questions:** ADR-086: what a card leaves out (T28, amended on the founder's word), where sunshine goes, how one comes back to a plan. What the mockups don't draw and the rules ask for is listed in the plan, with what is read differently.

**Next:** Read the pictures at 390 and 320 points and at 200 % text, show them to the founder, have the branch reviewed twice; then merge after the product's photos and the server's highest price.
