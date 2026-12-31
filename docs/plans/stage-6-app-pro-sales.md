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

1. **One list, « Ventes »** (`src/screens/ShopReservations.tsx` `Sales`, `src/pro/ReservationsFlow.tsx` `SalesHome`): « À remettre · 2 » and « Terminées ». To hand over: the nearest deadline first, then the plans' ones whose last day has passed, then those a problem holds, « Ne pas remettre · problème signalé », with no amount to collect, which the count leaves out. A card says the product with its photo, what the counter collects, « 14 000 F CFA à encaisser », and until when.
2. **The search is in the page:** the number is looked for in the list as it's typed, and, once whole, asked of the server, whose answer stands: a reservation cancelled a minute ago says so. A shop with no reservation at all keeps the field, over « Aucune vente pour le moment ». Another shop's number answers as one that doesn't exist (T7).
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

New: `M12-ventes`, `-plan`, `-dossier-et-ecart`, `-terminees` (and `-bas`), `-numero`, `-numero-incomplet`, `-numero-inconnu`, `-numero-en-cours`, `-numero-hors-ligne`, `-numero-echec`, `-hors-ligne`, `-echec`. Retired: `M12-liste`, `M12-dossier-et-ecart`, `M12-hors-ligne`, `M12-echec`, `M16-a-remettre`, `M16-a-remettre-plan`, `M16-remis`, `M16-contestes`, `M16-argent-de-la-boutique`, `M17-comptoir`.

## After the independent review

One fresh reviewer, on `95acf52`: no leak, no wrong handover, no wrong amount at the counter's page. Five points to fix and seven smaller ones. Fixed, the first five each with a test:

1. **With no reservation yet, Ventes had no search,** so a buyer who had just reserved couldn't be found. The field stays.
2. **A reservation cancelled since the list was read sent the cashier back to the list without a word.** Its page reads the list again before it says anything, and opens on what happened.
3. **A search the phone couldn't send, though it thought it was connected, had no « Réessayer ».**
4. **One the server finds over said « Vente terminée », then « introuvable ».** It says « Annulée » or « Expirée », as the list does, and opens.
5. **A whole number the list held wasn't asked of the server.** It is, and the answer stands.
6. A held reservation no longer says an amount to collect over « Ne pas remettre ».
7. The search's three other states and a plan's one past its last day are in the Lab; what's found is tested as heard; the field writes capitals; comments and the journal's test names say what's there.

Left to part 2, which draws Accueil again: its line says « contestée » where the card says « problème signalé ».

A second fresh reviewer read those fixes: nothing that must be fixed, two that should, two small ones, all fixed with a test:

1. **A reservation handed over at another phone, whose deadline then passed on this one's list, could read « Expirée » for its whole number.** The server's answer stands: « Retirée », and its receipt.
2. **A number the server finds over said « Annulée », though the server says the same of one whose time passed or that a case closed.** It says « Terminée », unless the list knows why.
3. One a case closed since the list was read opened Ventes at « À remettre », without its card. It opens at « Terminées », where the card says « Clôturée ».
4. The list that can't be read again before a released reservation is shown now has its test.
