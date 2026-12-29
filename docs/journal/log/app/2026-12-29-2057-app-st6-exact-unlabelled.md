#### 2026-12-29 20:57 UTC · app · app/st6-exact-unlabelled · PR none

**Did:** Corrected what a fresh reading of `a2e206d3f` found in this journal: the audit row of T71 for B05 still said a photo of the product itself bears « exacte »; PR #573's row had its merge under « Evidence »; the new row stood below an older one.

**Why:** The reading: no must-fix, two should-fix, small ones.

**Verified:** No code changed.

**Not verified:** The entry of 20:53 said nothing else needed verifying. One card doesn't meet the rule: a reservation's, in Mes réservations and on Accueil (`apps/mobile/src/screens/MyReservations.tsx` `ReservationCard`), draws « représentative » and a screen reader doesn't hear it. It was so before this branch; `app/st6-product-details` corrects it, with a test.

**Decisions and questions:** The contract's descriptions of a photograph still say « labelled » (`packages/contracts/src/schemas/catalog.ts`, `operations/catalog.ts`): the api lane is told; its answers don't change.

**Next:** `ci`, the PR, the founder's card.
