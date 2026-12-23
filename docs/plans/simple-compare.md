# Simplification, part 4 · Comparing offers

`app/st2-simple-compare`, the app lane. ADR-067.

The fourth of the seven parts the founder chose, in that order, on 23 December 2026 ("very simple and easily understandable"). As they read it on the card: "Two or three offers per screen: the total in large, the shop and its zone, then one line: « Neuf · garantie 12 mois · en stock ». The same facts in the same order for every shop. The rest is on the offer's own page."

Nothing new is drawn, and no route, command, permission or read changes.

## The comparison (B09 / Comparer)

Before: one offer filled a screen (a badge, the product, a photo's box, the label and the total, four rows, a date, a button), under a budget panel and two titles.

Now each offer is one card, and the whole card opens it, as in « Mes recherches »:

1. « Total pour 1 article » and the total, in large;
2. the shop and its zone;
3. the product as the offer names it;
4. « Neuf · garantie 12 mois · en stock ».

- **The product's line** is on every card, or on none (T73: the same fields on each). None when every offer is for the exact model asked for: the page's line has said it. Otherwise each names its own, with what its title leaves out: two sizes of a polo share one title (« Polo en coton · Taille M »).
- **A badge** only when there is something to say: « Alternative » (T28), « À reconfirmer », « Offre expirée » and the other states. « Offre privée » was on every card; the page's line says « Offres privées » once.
- **On the offer's page only:** the fees (the total includes them), the date the offer ends, the catalog's photo. An offer whose date has passed still says « Offre expirée » on its card at that instant (T1).
- **« Trier les offres »** from three offers, or while another order than arrival is chosen; two show together.
- **Offline**, the panel says once that the offers will open when the connection is back; « Données du dernier affichage » no longer repeats on each card. As before, they open nothing meanwhile. They lose their arrow.
- **After an edit of the request**, « Ta recherche a changé » says once who must act: « Chaque boutique doit confirmer son offre à nouveau. » The note at the bottom of the page goes; the offer's own page says its total may change.

## One offer (B09 / Offre)

- **What happened to the offer comes first**: expired, waiting for its shop, reserved, withdrawn. It was under the photos, below the screen, with a badge at the top.
- **The product, the shop and its zone once**, at the top. They were there three times.
- **The total's card** holds what it is made of and until when it holds. « Prix unitaire » shows when it isn't the total itself.
- **An alternative** is one card, « Alternative », « TCL … au lieu de Hisense … », each with what tells it apart. The card « Produit initialement demandé » goes.
- **One « Pas de photo »**: about the shop's own photos. With no photo in the catalog there's no empty box, as on the pages before a request is published.
- **« Voir la boutique »** follows « Poser une question privée ».
- **A revised offer** (F33) keeps its page; the sentence that repeated its button goes.

## What doesn't change

- **T8:** the budget is on the buyer's own page alone; an offer above it reads as not there.
- **T27, T54:** « Vérifier la nouvelle offre » before « Réserver », and the decline with its question, key and version.
- **T28:** a labelled total, private offers alone, « Alternative » with what it replaces, « Trier » by arrival, total or date, ties by id.
- **T71:** a photograph keeps its label; the shop's photos of the item stay apart, under their title.
- **T73:** no ranking, no preferred shop, no badge that isn't a state.

## Screens

`B09-comparer`, `B09-comparer-trois` (one exact model at three shops) and `B09-comparer-etats` (an alternative and an expired offer) in place of `B09-comparer-bas`, `B09-trier`, `B09-comparer-hors-ligne`, `B09-a-reconfirmer`, `B09-offre`, `-bas`, `B09-alternative`, `B09-offre-retiree`, `B09-offre-modifiee`, `B09-offre-expiree`, `B09-decliner`, `B09-decliner-trop-d-essais`, `B09-offre-declinee`, `B09-recherche-reservee`. The price's rows are shared with the review before reserving, which loses « Prix unitaire » the same way (`B22-a-retirer`, `-bas`, `B22-non-confirmee`).

New words:

- the page's line: « Offres privées · Téléviseur 43 pouces · quantité 1 »;
- a card's line: « garantie 12 mois », « sans garantie », « en stock », « indisponible »;
- after an edit: « Chaque boutique doit confirmer son offre à nouveau. », and on the offer « Ta recherche a changé. La boutique doit confirmer son offre, et son total peut changer. Tu pourras réserver ensuite. »;
- offline: « Ces offres viennent de ta dernière visite. Tu pourras les ouvrir au retour de la connexion. »

What the founder gives up, to say on the card: the comparison no longer shows the date an offer ends or its fees (they are in the total and on the offer's page), and with two offers there's no order to choose.

## Tests

`tests/match-words.test.ts` (a card's fields for every state, its words, when it names the product, when the order can be chosen, the price's rows), `tests/compare.test.tsx` (the flows: order, budget, expiry, revision, decline, offline), `tests/screens.test.tsx` (« B09's comparison and one offer, each thing said once »).

## Review

A fresh reviewer read the change with the rules above. No leak, and no change to a permission, a command or a rule of money. One thing that must be fixed, six that should, and small ones; all are fixed or answered here.

1. **An offer could say « Alternative » and name no product**, and two sizes could look the same, because the cards compared titles alone. They compare the exact model asked for, and each product says what its title leaves out.
2. Offline, a card that opens nothing gave no reason. The panel gives it.
3. « Les offres de la version précédente doivent être reconfirmées » didn't say who must act, nor that the total may change. Both are said.
4. « Plus disponible » alone in a line can read as "more available": « indisponible ».
5. The card said « Total » where the page said « Ancien total » for an offer withdrawn or suspended. Both say « Ancien total ».
6. Tests now hold each page's validity and fees, the alternative and the expired offer on their cards, and the cards that name no product.
7. KD4, KD19 and the rows of B09 say what each page leaves out.
8. A number stays with its unit in a card's line (T51), and an order chosen stays visible when the list gets shorter.

Kept as they are:

- « Frais obligatoires · 0 F CFA »: it tells the buyer there is no hidden fee.
- A total of eight digits in the amount's size breaks inside « CFA » on a 320-point screen with larger text, as it did on the offer's page. Nothing in the pilot's catalog costs that much.
