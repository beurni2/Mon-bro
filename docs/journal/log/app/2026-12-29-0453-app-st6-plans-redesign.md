#### 2026-12-29 04:53 UTC · app · app/st6-plans-redesign · PR none

**Did:** The founder's two asks of 04:37 and 04:39 UTC on 29 December 2026. « Prix de départ : 15 000 F », its amount crossed out, over a plan's price on the cards and the plan's page (`src/screens/PlanParts.tsx`; `start` in `src/api/plans.ts`, from an optional `starting_xof` that `src/api/shapes.ts` refuses unless it's above the maximum). Each amount says one thing (`priceOf` in `src/plans/planWords.ts`): « 14 000 F dès 3 acheteurs », « prix provisoire » once they have paid, « Tu ne paieras jamais plus. », with the maximum itself once the price is lower and « frais à part » with fees; three amounts at most on a card; « pour passer à 13 000 F »; the conditions start with what the starting price is. The shop's form: « Les prix du plan », « Plus il y a d'acheteurs, moins chacun paie. », « Tout le prix »; no yellow ground on its plan's price (`src/screens/{PlanEditor,ShopPlan}.tsx`). Accueil's pictures (`4f99fbc24`) read and sent to the founder.

**Why:** « i want people to the 15000 F as the original starting price »; « make sure to make less confusing ». ADR-086, ADR-087 (the api lane's); T9, T28, T33, T36, T47 to T49.

**Verified:** The 2,599 tests of the screens, the plans, the payment page, the shop's plans and the answers' shapes pass. Types, ESLint, Prettier and the copy lint are clean. The words were agreed with the web lane, whose public page takes them, and the field with the api lane.

**Not verified:** The pictures of this part, which the branch's `app` run takes; the field from the server, whose branch isn't on `main` yet; a fresh review of this part.

**Decisions and questions:** ADR-086 has three more points: one plain meaning for each amount, the starting price, the shop's form in the same words.

**Next:** Read the pictures, show them to the founder, give the web lane its five and the strings; a fresh review; a preview; the PR.
