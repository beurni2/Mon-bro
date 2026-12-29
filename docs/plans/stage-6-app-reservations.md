# Stage 6, app lane: a reservation, its pickup and a shop's page

Part 3 of `docs/plans/stage-6-app-photos-first.md`: the founder's ten design rules (29 December 2026) on B22, B23 and B31, from their two mockups (ADR-088). Who may read what, what a press does and the order of the reservation's page don't change: « One page: the amount, the shop, the deadline, then the code » (the founder, 23 December 2026, KD20).

## The rules, and what they ask here

| The founder's rule | Here |
| --- | --- |
| Clean, prominent catalog images | The product's photo beside its name at the top of a reservation and on each card of the list; a shop's own photos across the top of its page. A reservation's stays small, as on the founder's mockup of « Confirmer ma participation »: the sum, the shop, the day and the code come before anything else there (ADR-088's « large » is for the pages where a product is chosen) |
| Large typography for prices | « À payer au retrait » and its sum in the large type, on the reservation and on the list's card; the same pale green ground as a plan's amount, in place of the forest card |
| Warm off-white with white content surfaces | The shop, the code, a review: white cards, nothing boxed inside a box that doesn't need it |
| One primary filled button per screen | « Réserver »; on « Ma réservation », none until a state has one way on (« Voir mon reçu », « Suivre mon dossier ») |
| Short dates | « À retirer avant le 3 décembre à 14 h » keeps its hour: it's the last one (T4) |
| Different screens for each status | A reservation that's over (expired, cancelled, collected, not supplied) says so alone at the head of its page, as a plan that's over does |

## What changes

- **B22, « Vérifier ma réservation » and « Ma réservation »** (`src/screens/Reservation.tsx`): the photo and the name, the sum, the shop's card, the last day in bold beside its clock (and, before reserving, « La boutique te garde l'article jusque-là. »), the code. At large text the photo leaves its line to the words, as on a plan's pages. The shop's card opens « La boutique » as a whole, where it had a link under it.
- **B22, « Mes réservations », and Accueil's « Ton retrait du jour »** (`src/screens/MyReservations.tsx`): the whole card opens the reservation, as a plan's card does; its button goes. It's heard as one, « Voir ma réservation » first, and « Simulation — aucun argent réel » with it when the money isn't real (T44).
- **B23, the code** (`src/screens/Pickup.tsx`): on the pale green ground, centred. The check before it and what hides it don't change (T13, T14).
- **B31, « La boutique »** (`src/screens/Shop.tsx`): the shop's photos first (or « Pas de photo »; none for one that welcomes no buyer for now, as on W03), its name, its place and what it sells, « Boutique vérifiée » in one line, where it is and when it opens on one card, its prices on the cards of Le Prix du Jour (`src/screens/PackTile.tsx`), four before « Voir tous les prix », each with « Comparer », its Plans d'offre, then the reviews, each « Achat vérifié · Novembre 2026 ».
- **A reservation that's over**, whatever ended it, has its pictogram on the pale green ground, never the sunshine, which is a Plan d'offre's (T49). A cancelled one has the « i » and no longer the check: a check says something went well.
- **B24, the receipt**, draws its product with the same head (`ProductHead`), so its photo is the same small one. Nothing else of it moves.
- **B10**: with an odd number of packs, the last card is as wide as the others.

## A shop's photos

The contract has given them since Stage 2 (`PublicStorefrontView.storefront.photos`, public copies, the ones W03 shows); the app only checked they were a list. `shopOf` (`src/api/storefront.ts`) keeps their addresses alone, `https` ones only; one it can't draw is left out and the page stays. No new field is asked of the server, and Espace Pro's preview still shows none.

There's one copy of each, 1,200 points at most: a page with several loads two before its row slides, as a product's page does, but at their full size. The page's words never wait for them (T52). A small copy beside it is asked of the api lane for later. They're public files, so the phone's own image cache may keep them, as it does a product's; the page's answer stays in memory alone (`src/api/keys.ts`).

## Words

- **New:** « Photo de la boutique » (the sheet's title), « Photo de {name} » (heard), « Achat vérifié · {month} », « La boutique te garde l'article jusque-là. » under the last day, in place of « Cette réservation garde l'article pour toi pendant 24 heures. » and « … jusqu'à la fin de la prochaine ouverture de la boutique. »: the last day is right above it.
- **Gone, said already or saying nothing:** « Adresse et repère », « Horaires » and « Catégories » as headings, « Repère non renseigné. » and « Horaires non renseignés. », « À retirer » where « À retirer avant le … » stands under it, « En stock » on a shop's price (a price is listed only while the shop has the product, a screen reader still hears it, and B11 says it).
- **A shop's price is « 14 500 F » on its card**, as on Accueil's and B10's since ADR-086 and ADR-088, and « 14 500 F CFA » at large text and once opened. T48 names the short form for a Plan d'offre alone: its words are to follow in a rulebook pull request of their own, with the founder's yes.

## What's checked

- `tests/reserve.test.tsx`, `tests/reserve-price.test.tsx`, `tests/pickup.test.tsx`, `tests/plan-pickup.test.tsx`: the page's order, the shop's card opened, the last day, the code's check and mask.
- `tests/my-reservations.test.tsx`: the card opened, there and on Accueil, what's heard, the simulation said.
- `tests/shop.test.tsx`, `tests/shop-words.test.ts`, `tests/day-words.test.ts`: the photos, opened large, none for a closed shop, one that can't be drawn left out; the prices' cards and « Comparer ».
- `tests/screens.test.tsx`: every Lab state of B04, B10, B22, B23 and B31, and the sums' size at large text (T51).
- The Lab's states at 390 and 320 points and at 200 % text, beside `main`'s.
- Not in the session: real photos on a phone, TalkBack and VoiceOver.

## After the independent review

One fresh reviewer, on the working tree: nothing must be fixed; seven points worth fixing, all answered above or in the code. « Prix en boutique » is back under « Le Prix du Jour » on a shop's page, and « Comparer » on each price, seen and heard first. What the shop keeps, and until when, is said again before reserving. The sunshine leaves a reservation that's over. The tests that had only looked for a page now look for its last day in words. What the photos cost, and the short form of a price, are named here. Dead code and four comments that no longer held are gone.

A second fresh reviewer looked at privacy and security alone, on `65407b05a`: nothing must be fixed. The code is shown no earlier and kept no longer than before, no label says more than its card, and only public copies of a shop's photos reach the page. What the phone's own image cache keeps after sign-out is recorded (`docs/LIMITATIONS.md`), and the smaller copy of a shop's photos is asked of the api lane.
