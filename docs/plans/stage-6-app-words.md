# Stage 6: the app's pages say what is so

`claude/app-words-179881091626323`, on 1 January 2027, on the founder's word of 08:50 UTC (« Repair everything, these rules »). The app alone, and one more example in the contract: no route, field or migration changes, and it depends on no other open pull request. Sources: spec §4, §5, §12, §13; ux §03, §04, §06, §08, §16, §22, §23; B05, B06, B08, B16, B21, B22, B37, M04, M06, M08, M13, M17, M25; T1, T2, T4, T8, T20, T25 to T28, T34, T36, T38, T47 to T52, T54, T65; FQ115, FQ172; ADR-094, ADR-097, ADR-100, ADR-106, ADR-108.

## 1. A price older than seven days isn't ticked for the shop (M08; FQ172)

`src/pro/priceWords.ts` `preselected`. « Toujours le bon prix ? » ticks what one press can confirm (ADR-108). A price confirmed more than seven days ago no longer is: the shop ticks it once it has looked at it. One that ended before today says « Prix expiré depuis le 18 novembre ». In the list (`byNeed`), old prices come after those ticked already, so what the button counts is at the top; after a press for fifty, the next ones ticked come to the top too. An old price the shop ticked itself stays ticked when a search leaves it out. When none is ticked and some have expired, « Cochez les prix toujours bons. » stands over the button.

## 2. A request whose answer has expired stays in sight (M04)

`src/pro/requestWords.ts` `requestsOf`. An offer lasts a day unless its shop says otherwise; its request goes on for seven. Once the offer has expired, the request is on Accueil again, after those to answer, with « Offre expirée »: the shop may answer it again (ux §16). A paused one waits for its buyer, as before.

## 3. What a button waits for is said above it (B22, M17)

`src/screens/Reservation.tsx`, `src/screens/Counter.tsx`. « Réserver » waits for a box to tick when the price changed or the shop is outside the buyer's zones, and « Confirmer la remise » for the code, the receipt number and the box. They can be under the bar: the line over the button says what's left to do, and only that, and a screen reader hears it with the button (ux §04, §22). « Coche la case pour réserver. », « Saisissez le numéro du reçu, puis cochez la case. » It says nothing while the button waits for something else, which is said where it is: a quantity nobody can take, a code refused (T25), no connection. On the handover the branch's name stays there as well (T20).

## 4. Five pieces at most, said before the review (B05, B22; FQ115)

`src/requests/OneAtShop.tsx`, `src/daily/ReservePriceFlow.tsx`. A buyer who asked for eight read a total for eight, then a review for five. The product's page now says « 5 pièces au plus par réservation. », and the review opens at five with the same words.

## 5. A plan's words

- **The conditions** (B16; `src/plans/planWords.ts` `planTermsOf`): once the price has fallen as low as it goes, what's left at the counter still says « ou moins si le prix est plus bas à la fin », since the sum is the one at the first price (T28, T38).
- **A plan's card in « Mes boutiques »** (B37; `src/shops/newsWords.ts`): its price is named as on its own card, « prix de départ », « prix provisoire » or « dès 3 pièces réservées », with « Frais à part »; a screen reader hears its end with its day and hour (T4, T28, T38).
- **A place collected whose payment the partner took back** (B21; `src/api/shapes.ts` `isParticipation`): the page opens and says « Annulé par ton opérateur », with nothing said to be paid (T34). The contract gains that answer as an example. « Mon paiement » says « Annulé par ton opérateur » alone once the plan has its final price: it can't tell a product collected from a place lost, and the plan's page says which (`src/payments/paymentWords.ts` `paymentBody`).

## 6. A request sent to a category's shops (B08; ADR-094)

`src/screens/Manage.tsx` `reaches`. When nobody had the product, the buyer may send their request to the shops of a category. Its page's own commands, « Prolonger », « Rouvrir » and « Ajouter des zones », now say « les boutiques du rayon Électronique », where they said that the shops had registered the product (T65). When none of them can answer, for the product's state or its stock as much as its category, it says just that.

## 7. Words

- « Ton prix maximum » on the request's own pages, as on the search's first page (ADR-097): one name for one amount. It stays private, and the page says so (T8).
- An offer to confirm again: « Votre offre précédente est conservée. », and what to do, in the singular and the plural (M06).
- « Revenir aux Plans d'offre » at the end of a plan (M13).

## 8. Large text and narrow panels

- From 130 % text on, amounts and titles keep their letters' own spacing (`src/ui/Txt.tsx`): Android enlarged the tightening more than the letters, and « 15 000 F CFA » lost the space between its thousands (T48, T51). It follows the phone's setting while a page is open.
- A QR code that can't be drawn: its panel takes the card's width, so its words aren't cut (M25).

## Tests

`plan-words`, `payment-words`, `shop-news` (new), `api-shapes`, `price-words`, `prices`, `pro-home`, `offer-words`, `listed`, `manage`, `reserve`, `reserve-price`, `counter`, `large-text` (new), `screens`, `lab`; the contract's, the site's and Studio's on the new example.

## States

New, built from components: `B05-un-produit-cinq-au-plus`, `B08-ajouter-des-zones-rayon`, `M04-offre-expiree`, `M08-prix-anciens`, `M08-prix-tous-anciens`. Drawn again: B06 and B08's amount, B16's conditions, B22's review of a changed price and of a shop outside the zones, B28's payment taken back, B37, M06 to confirm again, M08, M17's handover, M25 without its code, and every amount at 200 %.
