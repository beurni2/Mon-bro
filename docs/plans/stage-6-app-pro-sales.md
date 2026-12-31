# Espace Pro, very simple: the whole, and its first part, Ventes in one list

Branch `app/st6-pro-sales`, from `main` at `c37583794` (31 December 2026). Sources: the founder's words of 31 December 2026, 21:57 UTC: « In Espace pro there is still too much useless and confusing ui/ux, I want you to make the entire espace pro very simple, easy to navigate and very professional »; their choice at 22:11 UTC on a card with the drawings, « Build it as drawn ». ux §01, §16, M04 to M20; spec §14, §18; ADR-067, ADR-088, ADR-089, ADR-096, ADR-103; ADR-108 here.

## The whole, as drawn

Four tabs in place of five: **Accueil** (what waits, then the clients' requests themselves), **Produits** (what's in the shop, and the Plans d'offre), **Ventes** (one list), **Boutique** (the shop's page, its money, its audience, its team). A tab shows only to a role that can use it. The header says the shop and its zone.

Two steps get shorter, which the founder's card said in so many words: an offer goes without a page to check it and without a box to tick on its availability, a sentence above its button saying it instead; the prices to confirm arrive ticked.

Five merges, each on the founder's own card, a page never gone before what it held has its new place:

1. **Ventes in one list** (this one).
2. Accueil with the clients' requests and the prices asked.
3. The Produits tab, four tabs, a tab only for a role that can use it.
4. The answer to a request, the prices to confirm, a product's page.
5. The shop's page on one page; a Plan d'offre in two.

## What was wrong in Ventes

Ventes opened on a board with four filters (« À remettre », « Remis », « Contestés »…), over a link to a second list, « Réservations », with the same reservations sorted otherwise, a button to a third page to search a number, and the shop's money. The same sale was on two pages, under two states, and a cashier with a client in front of them had three doors to choose from.

## What changes

1. **One list, « Ventes »** (`src/screens/ShopReservations.tsx` `Sales`, `src/pro/ReservationsFlow.tsx` `SalesHome`): « À remettre · 2 » and « Terminées ». To hand over: the nearest deadline first, then the plans' ones whose last day has passed, then those a problem holds, « Ne pas remettre · problème signalé », which the count leaves out. A card says the product with its photo, what the counter collects, « 14 000 F CFA à encaisser », and until when.
2. **The search is in the page:** the number is looked for in the list as it's typed, and asked of the server once whole. Another shop's number answers as one that doesn't exist (T7).
3. **The money goes to Boutique,** « Argent de la boutique », for whoever follows it (T20). Someone who only follows the money lands there from Ventes. Its pages are under `/pro/boutique/argent`.
4. **What the phone keeps:** the list of reservations, as before; the board's own copy goes (`src/api/cache.ts`, BUSTER 22).

The handover's page (M17), its code, its tick, its receipt and its checks are as they were (T13, T25, T54). Nothing changes on the server.

## What a shop no longer reads there

- « Remis le … » on a card of « Terminées »: it's on the receipt, one press away.
- « Montant prévu » on a cancelled or expired reservation: nothing is collected for it.
- The long sentence about a problem reported: it's on the reservation's page.

## Tests

`tests/reservation-words.test.ts` (the order, the two views, the count, the search, what a card opens), `counter-words`, `shop-reservations` (the page, offline, failed, refused, the search by the server), `counter`, `plan-counter`, `pro-home`, `offers`, `shop-money` (the money under Boutique, a finance role), `api-cache`, `growing`, `server-down`, `leaving`, `screens`, `lab`.

## States

New: `M12-ventes`, `-plan`, `-dossier-et-ecart`, `-terminees` (and `-bas`), `-numero`, `-numero-incomplet`, `-numero-inconnu`, `-hors-ligne`, `-echec`. Retired: `M12-liste`, `M12-dossier-et-ecart`, `M12-hors-ligne`, `M12-echec`, `M16-a-remettre`, `M16-a-remettre-plan`, `M16-remis`, `M16-contestes`, `M16-argent-de-la-boutique`, `M17-comptoir`.
