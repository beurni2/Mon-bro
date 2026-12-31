# Stage 6 (web): a Plan d'offre's public page, redrawn

Branch `web/st6-plan-page`, then `web/st6-can-still-fall` for the line under the price. Lane: web. Written on 29 December 2026 by the web thread. Since 31 December 2026, what it says of « Maximum » and of « Prix de départ » is replaced by `docs/plans/stage-6-web-plan-prices.md` (ADR-106).

## 1. What the founder asked

29 December 2026, 01:41 UTC, with two mockups of the app: the plan's pages look "more like a technical database interface than a modern shopping application". The app's pages are the app lane's (ADR-086). This is the public page of the same plan (W01), the picture a messenger shows with its link, and the plans' lines on a shop's page (W03), "so that both say the same": the same words, in the same order.

It follows the founder's design rules: the photo clean and first; prices in large type without yellow behind them; white surfaces on warm off-white; green for what's done and what to press; yellow for the best price alone; a progression rather than a table; one filled button; short dates; conditions in a section that opens; other content once a plan is over. It comes after ADR-085: a plan's highest price is the one at its minimum of buyers, since below it the plan brings nothing.

## 2. The page (W01), from the top

1. « Simulation — aucun argent réel » (T44), then the product's one to five photos (ADR-084): one fills the width, several slide beside each other under a finger or the arrow keys, without a script. « Photo exacte » or « Photo représentative » once when they agree, under each when they don't (T71).
2. The name, the pack its title doesn't state, « Debby Shop · Gounghin » to the shop's page, « Neuf · garantie 6 mois ».
3. The price in large, each number with one meaning (the founder, 04:39 UTC: "make sure to make less confusing"):

| When | Beside the price | Under it |
|---|---|---|
| Not open yet, or fewer paid than the minimum | « 14 000 F dès 3 acheteurs »: the price at the minimum, since with fewer the plan brings nothing | « Peut encore baisser à 12 500 F » |
| From the minimum on, while the last payments are checked too | « 14 000 F prix provisoire »: the price of the moment | « Peut encore baisser à 12 500 F » while it can; « Maximum : 14 000 F » once it's lower than that, since it climbs back if a buyer leaves (T28). « 14 000 F maximum » when it's the highest and can't fall any more: one price for all, a stopped plan, the last payments being checked |
| Decided | « Prix final » above it, how many buyers | « Prix fixé le … » |

   With fees: « Maximum : 14 000 F, frais à part », or the same after the first line, or after « maximum », when it's alone. A plan that needs one buyer: « 14 000 F maximum ». A plan paid in full from before ADR-085, whose highest price no success brings: the price at its minimum in large, then « Maximum : 14 000 F ». Nothing lower is said once the price is the lowest, once the plan is stopped, or while the last payments are checked.

   Until 29 December 2026, 06:42 UTC, that line said « Tu ne paieras jamais plus cher. » The founder: « remove the ' tu ne paieras jamais plus cher' and just keep the ' peut toujours baisser a .....' or something better ». The highest price of a plan that succeeds is still the first of the list below, and the most anyone pays is in the conditions, as an amount.

4. « **5 sur 10** acheteurs confirmés » and its bar; then one line, « Encore 3 acheteurs pour débloquer le plan. », « Encore 2 acheteurs pour passer à 13 000 F. » (only while somebody can still join) or « Le meilleur prix est atteint. »; then « Minimum atteint ».
5. « Plus on est nombreux, moins on paie »: the prices from the minimum on; « Prix actuel », on pale green, once the minimum has paid; « Meilleur prix » on the last one, on pale sunshine; both when the price is there. With one price for all, neither the title nor the list.
6. « Fin le 4 déc. à 18 h » and « Retrait du 5 au 11 déc. », heard with their weekday, year and hour. A collection that ends at midnight ends, without its hour, on the day before.
7. « Acompte : 2 500 F CFA », or « À payer : 12 500 F CFA », « + 150 F CFA de frais » only when there are some.
8. How to take part (FQ144), while the plan takes people; « Partager », the one filled button.
9. « Les conditions du plan », the browser's own disclosure: the maximum and what is paid, what « Prix de départ » is, the price at the minimum until it's reached, how the price can still move (down, up, or nothing once it can’t), the end and when the price is fixed, the collection with its place and what's left at most, until when to leave, what happens if the plan stops. Full dates and full amounts there.

Not open yet, full, stopped and being checked each say so above the price, never why (T10). After the decision the result takes the place of all of it: « Ce plan est terminé » and « Prix final » with when and where to collect, « Minimum non atteint » or « Ce plan a été annulé. », and that the money comes back when somebody had paid (T16, T36).

**« Prix de départ »** (the founder, 29 December 2026, 04:37 UTC: « i want people to [see] the 15000 F as the original starting price »): the shop's price without the plan, small above the large one, its amount alone struck out; by ear « Prix de départ, 15 000 francs CFA », since nobody hears a line through a price, and never between the price and its maximum, which would then be heard of it. Nobody pays it and no sum holds it; the conditions say so. It stays while the plan's price can still move or is about to be fixed, on a plan that takes nobody new too, and goes on a result. The page reads the contract's `starting_xof` (ADR-087, the api lane's): without it, nothing shows; one that isn't above the maximum is refused with its answer. The shared picture leaves it out: seen small in a conversation, a price struck out reads as the price.

**What changed in the model** (`apps/site/src/plan.ts`):
- the photos of the version sold (T72);
- the highest and the lowest price, each checked against the steps (T28), and the starting price above them;
- the steps a plan can end at: from its minimum. A plan paid in full before ADR-085 still says a price from one buyer: it keeps its terms, and the page leaves that step out;
- an open plan that leaves out its next price is refused, instead of a page without « Encore … ».

## 3. The picture and the shop's page

- **The picture** keeps its template, and says a price as the app's card does, each thing once. While the price is the most anyone pays, before the minimum and after it, its label says so, « Prix maximum, dès 3 acheteurs »; then « Prix provisoire », with « Maximum · 14 000 F CFA » beside it (T28). « Peut encore baisser à 12 500 F CFA » comes first while it can, then how many have paid. « Frais à part » when there are some. What is paid now isn't there (ADR-086). Before the opening: « Ouvre le … », the maximum and how low it can go. It still says the hour it was read.
- **A plan's line on W03** is the app's card: the photo, the name, « 14 000 F dès 3 acheteurs » while the price is still the most anyone pays, before the minimum and after it, then « 13 000 F prix provisoire »; « Peut encore baisser à 12 500 F » while it can, and « Maximum : 14 000 F » once the price is below it, as on the page (T28); how many have paid, until when. What is paid now isn't there: the founder put it on the plan's own page (ADR-086). The whole line opens the plan. For a plan paid in full the list can’t tell whether its maximum is the price at the minimum (one kept from before ADR-085 may have a higher one), so its line says « 14 000 F maximum ».

**In Studio** (S06), « Conditions du plan » says « Prix de départ », « 15 000 F CFA », what that price is and, while the plan runs, that buyers see it struck out: the shop types it, and Studio is where a false one is noticed (ADR-087). `apps/studio/src/plans.ts` refuses one that isn't above every price of the plan.

## 4. States and tests

`S06-prix-de-depart` in Studio. On the site, as in `docs/plans/stage-6-web.md`, sections 5 and 6, at 1280, 390, 320 and 200 % text, with axe, the keyboard and no script. New ones: `W01-cinq-photos`, `W01-prix-unique`, `W01-prix-de-depart`, `W01-conditions`, `W01-image-aucun-acheteur`, `W03-plans-offre-tous`. The open plan’s words are compared whole with what a sighted visitor reads, the other states’ by their sentences (`e2e/plan.spec.ts`); the model's refusals are in `src/plan.test.ts`.

## 5. What stays outside

A countdown that moves, the buyers' names, an « Ouvrir l’application » button (the app has no public link before the stores) and Plans d'achat (Stage 7).
