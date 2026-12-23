# Simplification, part 7 · Products and stock

`app/st2-simple-products`, the app lane. ADR-067.

The last of the seven parts the founder chose, in that order, on 23 December 2026 ("very simple and easily understandable"). As they read it on the card: "A plain list: photo, name, and whether it's available. Filters only once the list is long. Three numbers in shop words: « En boutique », « Réservés », « Libres »."

Nothing new is drawn, and no command, permission, read or route changes. What a branch registers, and what that opens to it, is as before (T65).

## Mes produits (M07)

Before: two filters over the first product, even for a shop with four; on each card « Actif », « État vendu · Neuf », « Disponibilité » and « Ce produit ne reçoit aucune nouvelle demande »; two paragraphs at the end.

Now, each product is its photo, its name, its line with the condition (« 43 pouces · Smart TV · Wi-Fi · Neuf ») and whether it's available, which is also where that's changed.

- **What stands in the way is said in the availability's place:** « En pause », « Retiré », or that the catalog no longer offers it. A paused product's availability is set once it's resumed; the server keeps the one it had.
- **« Inconnue » is « Disponibilité à préciser »,** on every page.
- **One filter, for more than ten products** (`LONG`, `src/screens/Products.tsx`): « Tous mes produits », « Disponibles », « Disponibilité à préciser », « Indisponibles », « En pause », « Retirés ». The first three look among the active ones. Removed products show there alone: a list of ten or fewer leaves them out, and adding one again starts from the catalog. Cat §5.2 asks for « active, unavailable, pending »: the first two are here, and pending has its own heading below.
- **« Sélectionner des produits »** comes under a short list, above a long one, and only when there are two to choose from.
- **What brings no request is said once,** at the end of the whole list, not of a filtered one: « Vous recevez les demandes qui correspondent à ces produits. Un produit indisponible ou en pause n’en reçoit pas. »
- **« Produits proposés »** heads what waits for Mon Bro's answer, says once that they bring no request yet, and shows each by name, where it stands and « Suivre ma proposition ». The empty photo frame, « Inscription » and « Disponibilité » go: nothing is registered.

**Adding products:**

- *Types of shop:* one sentence in place of a line and a card of two.
- *Search:* « Sous-catégorie » and « Marque » once there's more than a page of results, or while one is on, so a list of six isn't filtered; the page's number when there are two. How many are ticked stays (cat §5.2), under the button that reviews them. Four reassurances go: they said nothing was registered yet, and « Enregistrer mes produits » says when it is.
- *The product chosen:* « Neuf ou d’occasion ? » in place of « État vendu dans cette boutique », and no question for one sold in a single condition: « Neuf uniquement », on its own line. Its exact variant is said on its card, not on a second one.
- *Before and after saving:* the title counts them, « 2 produits à enregistrer »; each is its photo, its name, its line and its availability. Saved, a badge is left only on one that wasn't, with why, or was there already.
- *Cut by the network:* « Enregistré » or « Pas encore confirmé » on each, and « Réessayer l’enregistrement ». One not confirmed never reads as registered.

**« Gérer ce produit »:** nothing is said before a choice, and then one panel says what stops and what goes on (cat §5.2, §5.3); « Reprendre » promises requests only for a product that isn't unavailable (T65). « Reconfirmer les produits vendus » is « Toujours en vente ici ».

**A product proposed** (« Ma proposition »): « En revue » once on each page, not three times; refused, its title and « Pourquoi »; approved, « Ajouté à votre boutique », with its availability asked for only while it's still to say, or why it wasn't added and what to do. When the catalog takes it in the other condition alone, the page names that one: « Le catalogue le prend neuf uniquement : ajoutez-le seulement si vous le vendez neuf. » « Inscription · Non enregistrée », « Réponse · En attente » and « Son inscription est confirmée une seule fois » go. The form's questions are unchanged, but for « Est-ce un de ces produits ? » and « Choisir ce produit ».

## Stock (M11)

| Before | Now |
| --- | --- |
| Stock physique · 50 | En boutique · 50 |
| Réservations ordinaires · 5, Alloué au Plan d’offre · 30 | Réservés · 35, « Dont 30 pour un Plan d’offre » only when there are some |
| Stock libre · 15 | Libres · 15 |
| Manquant pour les réservations · 2 | « Il manque 2 unités pour vos réservations », over the numbers |

- **The list** says the three in one line, « Neuf · 50 en boutique · 35 réservés · 15 libres ». Products to put right come first, « À régler : il manque 2 unités pour vos réservations. »: the words of Accueil's « problème de stock à régler », which opens this list (part 6's review left it here).
- **A product's page** is headed by its name, then the three numbers, then « Historique ». « Écart » reads « Unités retirées », « Retrait d’un acheteur » « Remis à un acheteur ».
- **« Compter le stock »** asks « Combien en avez-vous compté ? », with the numbers recorded in one line above. The note says it's optional, as it was.
- **« Retirer des unités »** (« Signaler un écart ») asks « Combien en reste-t-il en boutique ? » and « Que s’est-il passé ? », still required.
- **A number that leaves reserved units missing** says how many before it's saved, on both pages, those missing already included. The old warning, « Les nouvelles allocations du produit seront mises en pause pendant la résolution », showed on every such page as soon as anything was reserved, before a number was typed.
- **« Catalogue partagé »** says a product's brand and pack once, and « Choisir ce produit ».
- M12 / Libérée says « 2 unités sont de nouveau libres », once, and « Voir le stock de ce produit ».

## What doesn't change

- **T65:** who sees a request is the server's; a proposal registers nothing until it's approved and the shop agreed.
- **T22:** every count, its version, its movement and its reason are sent and kept as before; the discrepancy is still the contract's.
- **T71:** « Photo du catalogue » and « Pas de photo », and the private photo of a proposal.
- **T54, T52:** the keys, what's held offline, and the time of a copy kept.
- **FQ34**'s words agreed with Founder Studio: « Rattachée à une référence existante » is « Déjà au catalogue », in Studio too with its redesign (the web lane, 23 December 2026); M11's own words change as above.
- **FQ30** (the French name for a Plan d'offre's units) keeps its question open for Stage 6, when they exist: its default label gives way to « Dont 30 pour un Plan d’offre ».

## Screens

`M07-mes-produits`, `-bas`, `-longue` (new), `-hors-connexion`, `M07-aucun-produit`, `M07-type-de-boutique`, `M07-recherche`, `-bas`, `-marques`, `-marques-erreur`, `M07-recherche-guidee`, `M07-aucun-resultat`, `M07-variante-et-etat`, `M07-variante-deja-enregistree`, `M07-verifier-la-selection`, `M07-enregistrement-a-reprendre`, `M07-produits-enregistres`, `M07-mettre-en-pause`, `-bas`, `M07-produit-propose-bas`, `M07-en-revue`, `M07-informations-demandees`, `M07-proposition-refusee`, `-rejetee`, `-retiree`, `-non-enregistree`, `M07-ma-proposition`, `-bas`, `M07-catalogue-partage`, `-bas`; every `M11-*`; `M12-liberee`, `M12-dossier-et-ecart`.

To say on the founder's card: with ten products or fewer, those removed no longer show; a paused product's availability is set after it's resumed; « Signaler un écart » is now « Retirer des unités ».

## Tests

`tests/products.test.tsx` ("up to ten products, no filter…", "more than ten products: one filter…", "a product sold in one condition only asks nothing…", and the rest on the new words), `tests/catalog.test.tsx` ("what's to settle comes first…", and the counts in their line), `tests/proposals.test.tsx`, `tests/screens.test.tsx` (M07 and M11: "three numbers, each read as one…", "removing more than the free stock says how many promised units will be missing…"), `tests/shop-reservations.test.tsx`.

## Review

One fresh subagent read the whole change before its first commit: 1 must-fix, 5 should-fix, 7 small points, all fixed.

- **The count of missing units** on « Retirer des unités » left out those already missing: it said 2 where 4 would be. It now counts as « Compter le stock » does.
- **Three sentences promised requests** a product indisponible doesn't bring (T65): after « Reprendre », after saving, and under a filtered list.
- **An instruction nobody could follow** (« choisissez l’autre état ») when the catalog takes a product in one condition alone: the page names it, and « Neuf uniquement » has its own line where it's confirmed.
- **A condition the catalog stopped taking** no longer holds « Confirmer ce choix » in silence.
- **The rest:** FQ34's note; the filter forgotten once the list is short; « en revue » and « de nouveau libre » said twice; « équipe catalogue » and « équipe Mon Bro » for the same people; tests on the number, the paused registration, « Reprendre » and « Sélectionner des produits ».
- **To look at in the screenshots:** the three numbers and the list's one line at 320 points and 200 %.
