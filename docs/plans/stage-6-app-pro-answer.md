# Answering, confirming, handing over: the four pages a shop works on

Branch `app/st6-pro-answer`, the fourth of the five parts of `docs/plans/stage-6-app-pro-sales.md` (ADR-108). Sources: the founder's words of 31 December 2026, 21:57 UTC, and their « Build it as drawn », 22:11 UTC, on drawings 5 to 8 (`app/espace-pro-simple/espace-pro-pages.png` in the project's files); ux §16, M05 to M08, M17; spec §5, §6, §9, §14; T1, T2, T8, T17, T22, T25, T26, T44, T47 to T54, T65, T67, T71; ADR-067, ADR-089, ADR-092, ADR-096, ADR-104.

## What changes

1. **Answering a request is one page** (`src/screens/Offers.tsx` `OfferCompose`, `src/pro/OffersFlow.tsx` `ComposeForm`). What the client wants, then « Votre offre »: the product, « Votre prix », « Garantie ». « Ajouter une photo, des frais ou une date » opens the rest, and opens by itself for a used item, whose photo is required. « Vous confirmez que ce produit est dans votre boutique. » stands over « Envoyer mon offre · 125 000 F CFA ». One press checks it on the phone and sends it.
   - The page « Vérifiez votre offre » goes, and so does the box to tick for the availability. **These are the two shorter steps the founder chose on the card of 22:11 UTC.** The amount the client would pay, fees and quantity included, is on the button; the server still refuses an offer whose stock isn't confirmed (T22).
   - An offer lasts 24 hours unless another date is chosen, or until the request ends when that comes first (`validityOf`), said under the closed line with « Photo obligatoire en cas de défaut visible. ».
   - While it goes, the page shows what was sent (`OfferSending`). If nobody knows whether it arrived, it stays, and only « Réessayer » goes on, with the same key (T54).
   - « Décrire mon offre avec mes mots » is with the optional part. Each value it proposes is still confirmed one by one before the offer can go (T67).
2. **« Toujours le bon prix ? »** (`src/screens/Prices.tsx`, `src/pro/PricesFlow.tsx`). Every price that can be confirmed is ticked already, up to 50; the shop unticks the one that moved, or changes it, then presses « Confirmer les 3 prix » once. **That's the third shorter step on the same card.** One it unticked or confirmed stays so for the day, the page left or not, until the app is closed. One whose amount a colleague changed since the page opened isn't ticked, and says so. All those ticked go, the ones further down too: the button counts them; with a search typed, only what it finds goes. A price past its 24 hours says « Prix expiré »; one that still counts says nothing under it.
3. **A product's page** (`src/screens/MyProducts.tsx` `ProductPage`): « Votre prix » and « Combien en stock ? » side by side, how long the price is shown, then a line each for « Vos photos et détails » (opened in its place), « Créer un Plan d'offre », « Historique du stock », « Mettre en pause ou retirer ». The photos and details open by themselves when something in them needs a look.
4. **Handing over** (`src/screens/Counter.tsx` `HandoverForm`): the product and its number, « À encaisser » with « 3 000 F CFA déjà payés en ligne, sur 14 000 F CFA » in the same block, « Code du client », « Numéro de votre reçu », the tick, the branch over « Confirmer la remise ». **Every check stays:** the code, the receipt number when money is due, the tick, the amount sent with it. « Une fois la remise confirmée, le code est utilisé. » goes.

Nothing changes on the server, and no field is read that wasn't.

## Where it differs from the drawings

- The handover has no photo: the server's answer for one sale holds none (`CounterPurchase`), and adding one is the api lane's to do.
- A product's price line says that saving shows it 24 hours more, since pressing « Enregistrer » confirms it (T2, T26).
- The one product that matches a request is said, not drawn as a choice.

## Tests

`tests/offers.test.tsx`, `offer-words`, `offer-guide`, `leads`, `lead-report`, `lead-thread`, `leaving`; `prices`, `price-words`; `products`, `product-details`, `own-photos`; `counter`, `counter-words`, `plan-counter`, `plan-pieces`; `screens`, `lab`, `copy`.

## States

New: `M06-envoi-en-cours`, `M06-envoi-non-confirme`. Retired: `M06-apercu-acheteur`, `M06-apercu-acheteur-bas`. Drawn again: M05 / Détail, M06's form, M07's product page, M08, M17's handover.

## After the independent review

One fresh reviewer, on the working tree: no leak, two points that must be fixed, six that should, five small ones. Each was checked in the code, and fixed with a test where there's behaviour:

1. **An offer of unknown end, sent again and met by « trop d'essais », became a form again,** so another amount could have gone under a second key. It stays on its page, with « Réessayer » and the same key (T54).
2. **Prices confirmed with the answer lost were ticked again.** The list read again counts as the answer, and they stay unticked for the day.
3. **A price a colleague changed was ticked at its new amount** on the read that follows the opening. It's left unticked and says it moved (T2).
4. **What was unticked came back ticked after Back.** It's remembered for the day, in memory.
5. **The plan said that no price goes unread.** It's not so: the founder's card says it.
6. **An expired price looked like a live one.** « Prix expiré » is back under it.
7. **The offer's last day wasn't said before sending,** nor was the photo a visible defect asks for. Both are under the closed line.
8. Small: no offer goes with a proposal nobody confirmed, whatever calls it (T67); the sentence above « Envoyer mon offre » is the button's hint to a screen reader; the price's and the stock's hints are heard with their fields; two strings nobody used.
