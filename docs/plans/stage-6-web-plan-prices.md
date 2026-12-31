# Stage 6 (web): a plan's prices, three at most

Branch `web/st6-plan-prices`. Lane: web. Written on 31 December 2026 by the web thread. The rule is ADR-106 (the app lane's pull request, with FQ170 and the new text of T28); this is its part on the public pages and in Studio. It replaces what `docs/plans/stage-6-web-plan-page.md` says of « Maximum » and of « Prix de départ ».

## 1. What the founder asked

31 December 2026, 19:50 UTC, with a picture of a price panel (« Prix de départ : 7 600 F » struck out, « 7 000 F prix provisoire », « Peut encore baisser à 6 000 F », « Maximum : 7 500 F »): "I want the wording to be like this, but remove maximum: 7500 F, because there are so many prices and it becomes confusing. And also during the plan creation remove the prix de depart cause a partir de 1 is already le prix de depart".

And at 19:38 UTC, of a photo in the app: "it is optional", not « facultatif ».

## 2. What a plan says

« Prix de départ » is the plan's own first price, the contract's `maximum_xof`, on every plan, those already published included. The shop's price without the plan (`starting_xof`, ADR-087) is read nowhere any more; the api lane then takes it out of the contract.

| When | Over the price | The price | Under it |
|---|---|---|---|
| Still the first price | nothing | « 7 500 F prix de départ » | « Peut encore baisser à 6 000 F » |
| It has dropped | « Prix de départ : 7 500 F », its amount struck out | « 7 000 F prix provisoire » | the same, until it's the lowest |
| A plan with a minimum, not reached or not open yet | the first price, struck out, only if it's above | « 13 500 F dès 10 pièces réservées » | the same |
| One price only | nothing | « 13 500 F le même prix pour tous » | nothing |
| Decided | nothing | « Prix final » above the price | how many pieces |

Nobody is promised a lower price once Mon Bro has stopped the plan, nor while its last payments are checked. The same words stand on the plan's page (W01), on its card on the shop's page (W03), and in the picture a messenger shows, where the amounts say « F CFA ». Two differences: before the opening, the picture says « Ouvre le … » in large and « Prix de départ : … » (or « Prix : … ») beside it; and the card of a plan paid in full whose minimum isn't reached says « prix de départ », since a shop's list doesn't say the price at the minimum (ADR-085).

**Fees** (T32) are said beside what is paid now, no longer in the price panel. Where nothing is said of what is paid now, on the shop's card and in the picture, « Frais à part » stands under the prices.

**« Les conditions du plan »** (T28, T33):
- « Le prix de départ : 7 500 F CFA pour ce produit. Le prix ne peut pas monter plus haut. », with « , frais à part » after the amount, or « par pièce ». A plan of one price: « Le prix : 13 500 F CFA pour ce produit. »
- In full: « Pour participer, tu paies le prix de départ, 7 500 F CFA. Si le prix est plus bas à la fin, la différence te revient. »
- At the counter: « Il te reste 6 000 F CFA à payer, ou moins si le prix est plus bas à la fin. », and only the first half for a plan of one price. A plan of one price paid in full: « Au retrait, tu n’as rien à payer. »

A plan paid in full takes its first price even once the price is below it. Under « À payer », beside that price struck out, the page then says that the difference comes back, without opening the conditions.

« Maximum » stays where a buyer agrees to a sum (the app's checkout, T33) and on Studio's page of a payment, which says what that buyer agreed to.

## 3. Studio

- A plan's page (S06) no longer says a « Prix de départ » beside the plan's prices: the first of them is it.
- « Optionnel » in place of « facultatif » everywhere (S01 to S14), each agreeing with its noun.

## 4. Code and tests

`apps/site/src/plan.ts` `priceSaid`, `planPrice`; `app/plan-price.tsx` `PlanPrice`; `app/plan-offre/[public_id]/parts.tsx` `PaidNow`, `Terms`; `src/plan-image.ts` `planImage` and `image/card.tsx`; `app/boutique/[public_id]/parts.tsx` `PlanRow`. `src/plan.test.ts` (« priceSaid », « planPrice »), `src/plan-image.test.ts`, `src/storefront.test.ts`; `e2e/plan.spec.ts`, `e2e/plan-image.spec.ts`, `e2e/storefront.spec.ts`: every answer of the test double carries a `starting_xof` of 99 000 that no page may say, and no page says « maximum ».

New pictures: `W01-prix-de-depart`, `W01-paiement-integral-prix-baisse`, `W01-image-prix-de-depart`, `W01-image-noms-longs-prix-baisse`. `S06-prix-de-depart` is gone.
