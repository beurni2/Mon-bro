# Simplification, part 3 · Each page says a thing once

`app/st2-simple-labels`, the app lane. ADR-067.

The third of the seven parts the founder chose, in that order, on 23 December 2026 ("very simple and easily understandable"). As they read it on the card: "Role and shop once, in the top bar. The shop's name stays above a button only when it changes stock or hands over goods. The budget on one line, « visible par toi seul ». One small « Pas de photo ». Long references only where someone will ask for them: the counter, a receipt, support."

Nothing new is drawn, and no route, command, permission or read changes. This part only takes labels away, or brings two together.

## What changes

1. **The role, in the top bar.** « Espace Pro · Responsable » over the business and the branch, on every page of Espace Pro. The « Rôle · … » pill under the header goes everywhere, with « Rôle actif · … » in a refusal. The role's own page (M03) keeps its card without the shop's name.
2. **The shop's name above a button** stays in three places, the ones T20 names: a stock count or correction (M11), « Confirmer la remise » and « Vérifier la vente » (M17). It goes from the other 30 or so buttons, and from the bodies that repeated the header: « Produits de Maison Awa · Gounghin », « 2 produits · Maison Awa · Gounghin », the article's « Boutique · … », the team's cards, the empty tabs, the shop's own offer, the verification page. What the buyer will read (M06's check) still names the shop, and so does a proposal opened from another branch, since the header names a different one.
3. **The budget** is one block wherever the buyer reads it (B05's proposal, B08, B09): « Ton budget : 150 000 F CFA », « Visible uniquement par toi ». For several articles it says how many. Before, five lines in a box.
4. **A missing photo** says « Pas de photo », small. Before: « Photo du catalogue », « exacte », « Visuel non disponible ». One that can't be loaded says « Photo non disponible ». A photo that's there keeps its kind, « exacte » or « représentative » (T71). An offer without photos of the article says so in one line, instead of a title, an empty box and a note.
5. **References.** The search's (« Recherche RCH7-K4TX · version 1 ») shows in support only. A reservation's shows on its own page, at the counter, on the receipt and in support, no longer in « Mes réservations »'s cards nor on Home; there an expired one says when it ended. One collected or cancelled has no date yet: the server's list doesn't give it, asked of the api lane. « Version 1 », « version 2 » go with it, except where a shop's accepted revision is said to be the one in force: « Offres d'avant ta modification », « L'acheteur demande maintenant 2 articles », « Brouillon conservé ».
   A shop no longer reads a request's reference anywhere: its support has no form that asks for one yet (FQ48 says so).
6. **A conversation** names the request by its product and quantity, and the buyer « Acheteur ».
7. **A page's title once.** « Mes réservations » and « Mes préférences » were in the top bar and again under it. « Demande signalée » (M05) is said by the thanks alone; the page opened again keeps the words.

## What doesn't change

- **T8.** The budget is read by its buyer only, on the same pages as before, and still says who sees it. The words stay the spec's « Visible uniquement par toi » (ux §04), on a second, smaller line: they fit anyone, where « par toi seul » wouldn't.
- **T9.** The shop never had the buyer's name, and still doesn't.
- **T20.** The active branch shows on every Espace Pro page, in the header, which doesn't scroll away, and right above each button that changes stock or hands over goods. The switch between branches stays in the header.
- **T71, FQ56.** A photograph keeps its label, an offer's own photos stay apart from the catalog's, under their title.
- **T51.** The header's role is read before the business and the branch. The references that remain are still spelled letter by letter.
- The server still draws and sends the references; support finds a search, an offer or a reservation by its own.

## Screens

Every Espace Pro state changes by its header (155 of them) and most by their dock. On the buyer's side: B04's reservation card, B05 / Corriger, B06's product, B07's confirmation, B08, B09, B22's list and cards, B23. The other states only change by the photo's box.

## Tests

`tests/screens.test.tsx` holds the rules for every Lab state: no page of Espace Pro says the role twice, the branch above a button only in the three places, no search reference outside support, one « Pas de photo ». The header's branch goes under the names with large text (T51). The flows' tests keep their commands, keys, privacy and refusals.

## Review

A fresh reviewer read the change with the rules above: nothing that must be fixed, five things that should, eight small ones. All are fixed or answered here.

1. A shop's offer waiting for its reconfirmation said the buyer's quantity had changed when only the condition or the specifications had. The sentence about the quantity shows only when the quantity differs; otherwise the page says the search has changed.
2. With large text the branch beside the names broke « Responsable » in two. It goes under them.
3. A shop no longer reads a request's reference anywhere. That is what the founder chose; FQ48 and this plan now say it.
4. A test looked for a label that no longer exists, so it proved nothing. It looks for the one that replaced it.
5. The verification page still said « Dossier · Maison Awa · Gounghin » under a header that says it.
6. « Mes réservations »'s collected and cancelled cards have no date. The contract's list doesn't give one; asked of the api lane.
7. A photo that couldn't be loaded read « Pas de photo », as if there were none. It says « Photo non disponible ».
8. The flows' tests check the shop's name above « Enregistrer » and « Confirmer la remise », not only the Lab.
9. A closed request that a shop never answered named no product. It does.
10. « Mes réservations », « Mes préférences » and M06's question said their title twice.
11. Unused words, a dead property and old comments, removed.

Left for the next parts, which redraw those pages: « Offre privée » as title and badge on an offer (part 4), the requested product three times on an alternative (part 4), the receipt (part 5).
