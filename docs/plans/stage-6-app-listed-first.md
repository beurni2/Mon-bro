# The app: Trouve-moi ça shows what shops already list, first

Branch `app/st6-listed-first`, after the founder's words of 30 December 2026 (21:09 UTC), in the project's chat:

> When a user search an item on trouve moi ça if the item is found and is inferior or equal to the buyer price just show the these
> listed item and their seller ( merchants does not have to constantly answer buyers requests. buyers requests are sent to merchants
> when their requested price is below what merchant listed and decides that he wants his request to be sent to merchants, otherwise
> products in his price bracket or lower are shown to him). And if the requested product is not found give the option so the buyer
> can send that request to boutiques in that category. […] And also make sure that trouve ça is very easily understandable navigable
> and very simple, I do not want it to be confusing and overlapping with les prix du jour

They were shown six pages drawn from the app's own components, and chose « Build it this way » at 21:21 UTC.

Sources: those answers; ux §04, §08, §09, B05 to B08, B22, M05, M06; T1, T2, T4, T7 to T9, T14, T28, T47 to T54, T64 to T69, T73; FQ159
and ADR-094 (the server's rules), **FQ161** and **ADR-097** (the app's). The server's plans: `stage-6-listed-first.md`,
`stage-6-category-requests.md`.

## The way through

1. **« Que cherches-tu ? »** One page: the product, « Ton prix maximum », the zones, « Chercher ». Both the words and the price are asked
   for. A signed-in buyer may still say it (Stage 2A).
2. **What the shops list** (`/trouve-moi-ca/resultats`). One of three pages, by what `searchListedProducts` answers:
   - **« Trouvé à ton prix »**: a card for each product at each shop, cheapest first, each opening its page
     (`/trouve-moi-ca/article/<price>`): the photo, the price, the shop and its zone, when it was confirmed, what the shop says of it, and « Réserver »,
     which is Le Prix du Jour's reservation of that price. No request is offered, and none is counted.
   - **« Pas encore à ton prix »**: what it starts at in the buyer's zones, no shop named; « Demander un meilleur prix ? » and « Envoyer ma
     demande »; or « Changer mon prix ».
   - **« Aucune boutique ne l’affiche »**: « Envoyer ma demande », to the shops that sell the product; with none, to those of its
     category; for a product the catalog doesn't know, to those of the category the buyer chooses.
3. **« Envoyer ma demande »** sends it: the page has already said how many shops get it, what they'll see and what they won't. A guest
   reads no number, signs in at that tap, and comes back to the same page.

**« Précise ta demande »** (the former composer, `/trouve-moi-ca/composer`) is optional, one line away: the condition, how many, what matters
about the product, a photo. « Compléter ma demande » opens it when the category needs an answer (T64).

## What goes

- B05's catalog results as the first answer to a search: they stay for « Changer de produit » on a request already sent, and for a
  family's models.
- B06 as a step everyone goes through, and B07's review page with « Voir l’aperçu boutique »: the results say it in three lines.
- « Proposer ce produit » from a search that found nothing, since the buyer can now ask the shops. It stays in the guided search and in
  Le Prix du Jour.

## Choices made on the way (FQ161)

- **The price is asked for.** It's what tells this page from Le Prix du Jour, which compares every shop's price for one product. Without
  it there's no « à ton prix », and the page would list what the other does.
- **What's typed is searched as written.** Mon Bro's guidance opens from the microphone, or when a search guided earlier is still there.
- **Once the buyer has chosen a product of the catalog,** the search is for that product, with what they said it must have; « Ce n’est pas
  le bon produit » reads what else their words find, apart.
- **What a request names:** what the buyer chose; else the first product the words find; else the words themselves. « Ce n’est pas le
  bon produit » changes it, and says the words themselves are possible (« Un autre produit »).
- **No category is ever chosen for the buyer** when the product is in their own words.
- **« Tu ne verras que les réponses à ton prix. »** is said before sending, because an offer above it is left out without a word (T8).
- **« Demander un meilleur prix ? » is for something new** of the catalog that shops list above the buyer's price. A second-hand product, or one
  in the buyer's own words, is asked for without naming a price that isn't its own (FQ108).
- **The number of pieces follows** from the search to the reservation, five at most (FQ115), and a price that changed since says what it was.
- **A phone number or an e-mail in the words** brings the warning B07 already had, since shops read them (T14).

## The shop's side

- A request says « L’acheteur cherche moins cher que les prix affichés. » when that's why it was sent, and never the amount (T8).
- One sent to a category's shops says so. When the buyer takes another product, a shop that sells some of that category chooses among
  them, and nothing is chosen for it; under them, « Vous avez exactement ce produit ? » and « Ajouter ce produit ». A shop with nothing to
  offer reads « Vous avez ce produit ? » and the same link. Coming back, the request is read again, and takes its offer. An offer still
  comes only from a registered product (T65).
- With no product that answers, no form opens, so the guidance for an offer isn't asked for either (the contract answers it 409).

## Kept as it was

One request for one tap, under one key (T54): a try whose answer was lost stays on the phone as it went, and until it's answered the
page shows that request alone, with « Réessayer », which sends it again, the same. The draft on the phone alone, seven days; the price
read again at reservation (T2); the same drawing for every shop's price (T73); what shops list kept in memory only, so that offline
nothing of an earlier search is shown as today's (T52); a buyer's own requests, their
offers and « Modifier », which now reads a request in the buyer's own words too.

## Tests

- `tests/find.test.tsx`: the first page. `tests/listed.test.tsx`: the results, a product at its shop, the request's three ways, the reservation, a guest, no zone,
  offline. `tests/publish.test.tsx`: what a send comes to. `tests/compose.test.tsx`: « Précise ta demande ».
- `tests/voice.test.tsx`, `tests/guided.test.tsx`: the microphone and the guided search from the new first page.
- `tests/edit.test.tsx`: a request in the buyer's own words, changed, and another product chosen in its place.
- `tests/leads.test.tsx`: « cherche moins cher »; a category's request, the product added, then the form.
- `tests/api-shapes.test.ts`: `searchListedProducts`'s answer, refused when a figure doesn't hold. `tests/shop.test.tsx`: which pages lead to a shop's page.
- `tests/screens.test.tsx`, `tests/lab.test.ts`: every new state, at 390 and 320 points and at 200 %.

## Screens

In `design/reference/INVENTORY.md`: 41 new states of B05, B06, B08 and M05, built from components after the approved drawing; 16 retired.
