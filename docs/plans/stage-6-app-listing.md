# Stage 6, app lane: a shop lists a product in three pages

The founder, 08:00 UTC on 29 December 2026: « make the process of a shop owner listing his products be so simple, easily understandable and [professional] ». Shown pictures of a shorter way, they chose « Build it, price on every product » at 08:15 UTC. That's ADR-089. It's part 2 of the founder's design rules on the rest of the app (`docs/plans/stage-6-app-photos-first.md`, on `app/st6-day-prices`).

## Today

Counted in the code, for one product with its price and its quantity: Mes produits, « Quel type de boutique avez-vous ? », « Quels produits vendez-vous ? », « Vérifier le produit vendu », back to the search, « Vérifier ma sélection », « Vos produits sont enregistrés. », then Prix, then Stock and Compter le stock. Nine pages, and three buttons that each save a part.

## The new way

1. **Mes produits.** Each product on a card: its photo, its name, Neuf or D'occasion, its price while it counts, how many are left. One filled button, « Ajouter un produit ». A press on a card opens the product's page, to change it.
2. **« Quel produit vendez-vous ? »** One field. The catalog's products with their photos; « Dans votre boutique » on those already there. No tick, no type of shop, no filter. « Mon produit n'est pas dans la liste » under them.
3. **The product's page.** Its photo, its name, Neuf or D'occasion when it's sold both ways, « Votre prix », « Combien en avez-vous ? », « Ajouter à ma boutique ». Then Mes produits again, which says « Le ciment Bâtifort est dans votre boutique. ».

**A product that isn't there** is one short page: its name, its brand if it has one, its category, Neuf or D'occasion, a photo if they like, « Envoyer à Mon Bro ». It says « Mon Bro le vérifie, puis l'ajoute à votre boutique »: sending it is the shop's word that it may be added there (cat §6.2; FQ54). Studio completes the rest.

## The rules it keeps

| Rule | How |
| --- | --- |
| Nothing is registered without the shop's own press (cat §5.1, §5.2; T65) | One product, its page, one button. The page is the summary the specification asks for |
| Price and quantity stay optional (cat §5.1) | Left empty, nothing is said about them. Mes produits then says « Ajoutez votre prix » |
| A price counts 24 hours (T2) | « Montré aux acheteurs pendant 24 heures. » under the field; past it, « Prix à confirmer » on the card |
| Private prices stay private (T4, T28) | This is the shop's public price, and the page says so. An offer's price is never read or proposed here |
| Who may do what (FQ35, T20) | The owner and a manager see both fields; a sales clerk the price alone, with « En stock » or « Épuisé » in place of the count; anyone else reads the list |
| Stock moves through the ledger (T22) | The quantity is a count, at the version read |
| One command a write (T54) | One key for the page's button until the server has answered; a lost answer keeps the page as typed and the same key |

## When there's no price field

Le Prix du Jour compares new goods, and only those exact enough for two prices to be for the same thing (FQ108, `packGaps`). For a used item, or a product whose size or model Studio hasn't given, the page says « Vous donnez votre prix à chaque demande. » in place of the field. FQ155 asks the founder whether used goods get a public price too; nothing here depends on the answer.

## What's asked of the server (the api lane's, ADR-090 if it needs its own)

- A price for a product Studio doesn't follow yet.
- One command: the registration, the first price, the count, all or nothing.
- Mes produits' price and quantity with its list, so a weak connection makes one read.

## What goes

The type of shop (F04), the selection and its review (F06 to F09 of handoff 3), the brand and category filters. The words said in one's own way (the guided search, off until its targets are met) keep their place on the search page. Prix (M08) and Stock (M11) stay for the morning's round over many products.

## In what order

1. The pages, in the Lab, from the pictures the founder approved.
2. The server's contract, once on `main`: the pages on it, over the fake API.
3. A fresh review, and one for privacy; the emulator's pictures; the founder's card.
4. On `dev`, the founder adds a product as a shop would.

## What's checked

- `tests/products.test.tsx`, rewritten for the new way: added with a price and a count; with neither; by a clerk; a product already there opened to change it; a used one; a lost answer and its retry under one key; a price changed meanwhile by a colleague; another branch chosen while the page is open; offline.
- The Lab's states at 390 and 320 points and at 200 % text.
- `docs/INVARIANTS.md` T2, T4, T20, T22, T54, T65, T71 on each.
