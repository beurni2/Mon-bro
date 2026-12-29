# Stage 6, app lane: the rest of Espace Pro

Part 4 of `docs/plans/stage-6-app-photos-first.md`: the founder's ten design rules (29 December 2026) on a shop's plan (M14, M15), Accueil (M04), its prices (M08), its reservations (M12) and the counter's list (M16), from their two mockups (ADR-088). Who may read or do what, and what each press does, don't change.

## The rules, and what they ask here

| The founder's rule | Here |
| --- | --- |
| Clean, prominent catalog images | The product's photo on every card that names one: a reservation, a sale, a price, a plan in Offres; beside its name at the top of a plan's page |
| Large typography for prices, no needless yellow | What the counter collects is the largest thing on its card; a price in Prix is larger than the words beside it. Yellow stays for a plan's best price |
| White surfaces on warm off-white | One white card a price, a reservation, a list of things to do; the plan's price on the pale green ground, as the buyer's page has it |
| Price tiers as a progression | « Vos prix »: the buyer's own steps, « Prix actuel » and « Meilleur prix » on theirs, the bar of the buyers above |
| One primary filled button per screen | « Voir les réservations à remettre » is a plan's one button once it's decided, « Partager le plan » while buyers can join it |
| Short dates | « Retrait avant le 3 décembre à 14 h », « Délai passé le 2 décembre à 10 h »: the hour stays, it's the last one (T4) |
| Deposit, final price and what's left told apart | Decided: « Prix final » alone in large, then « 30 acheteurs », « Déjà payé en ligne », « À encaisser au comptoir » on one card |
| Different screens for each status | A plan that didn't reach its minimum, or cancelled, says so alone at the top, as it did |

## What changes

- **One card for a reservation and a sale** (`src/screens/SaleCard.tsx`): M12's list, M16's three filters, the cashier's Accueil, the search's answer and « Réservation libérée ». The photo, the product, its reference, the sum, until when. The whole card opens it, in place of a button in it; it's heard as one, what it opens first. Its section's title or its filter says its state, so no pill repeats it. The search's answer stands under neither: a screen reader hears the state on it (T51).
- **M04, Accueil**: how many, in large, then what it is, a line each on one card, each line pressed as a whole. On a narrow phone with large text, the number goes over its words, so no word is cut (`UNDER`).
- **M08, Prix**: a card a price; « Modifier » under it. On a phone 320 points wide the photo leaves its room to the name.
- **M14 and M15, a shop's plan** (`src/screens/ShopPlan.tsx`): the buyer's page's parts (`src/screens/PlanParts.tsx`) under the shop's words. Its card in Offres opens as a whole.
- **M12, « Réservation libérée »**: the reservation's own card, then what's free again.

## What the phone keeps

The lists of reservations, sales and prices kept for offline (T20, T52) now hold each product's catalog photo: its kind, its words and one address, never the image's id. It's Studio's public photo, the one any buyer sees (cat §4.2, T71). The answers gave it already; the app left it out while no card showed it.

## Words

- **New:** « Retrait avant le {date} » and « Délai passé le {date} » in place of « Échéance · {date} » and « Échéance passée · {date} »; « Dernier jour passé le {date} »; « Vos prix », « Dès 10 acheteurs », « Prix actuel », « Meilleur prix » on the shop's own plan; « Maximum : 15 000 F ».
- **Gone, said already:** the state on each card, « Libérée » and « Libération enregistrée le … » (the card says when its last day passed), « Ouvrir la réservation R3K8-4TXD » as a button's name (the card is the button).
- **« 12 000 F »** on a shop's own plan, as on the buyer's (T48, for a Plan d'offre alone). Reservations, sales and Prix keep « 2 500 F CFA ».

## What's checked

- `tests/counter-words.test.ts`, `tests/reservation-words.test.ts`, `tests/shop-plan-words.test.ts`: what each card and page says, by eye and by ear.
- `tests/counter.test.tsx`, `tests/shop-reservations.test.tsx`, `tests/plan-counter.test.tsx`, `tests/pro-home.test.tsx`, `tests/prices.test.tsx`, `tests/shop-plan.test.tsx`, `tests/growing.test.tsx`: what each press opens, what's kept on the phone, what's read again.
- `tests/screens.test.tsx`: every Lab state of M04, M08, M12, M14, M15 and M16.
- The Lab's states at 390 and 320 points and at 200 % text, beside `main`'s.
- Not in the session: real photos on a phone, TalkBack and VoiceOver.

## After the independent reviews

One fresh reader of the whole change, one of privacy and security alone: nothing must be fixed, no leak. Corrected before the commit:

- **The last hour of a plan's pickup** is back on M14 and M15: « Retrait du 5 au 11 décembre à 18 h » (`src/pro/shopPlanWords.ts` `pickupOf`; T4). A pickup that ends at midnight names its last day alone.
- **A photo's kind is heard** where the whole card is one button (`src/screens/SaleCard.tsx` `photoHeard`; T71).
- **What's kept on the phone** is said as it is, one public address of the photo with its words and kind, in the code's comments and its tests (`tests/api-shapes.test.ts`), and the saved copies made before the photos were kept are dropped (`src/api/cache.ts` `BUSTER`).
- **The search's answer says its state** to a screen reader, as its filter does for the others.
- « paiements confirmés », the way from a finished plan to its pickups, and a kept photo each have a test that fails without them.
