# Simplification, part 6 · The two home pages

`app/st2-simple-home`, the app lane. ADR-067.

The sixth of the seven parts the founder chose, in that order, on 23 December 2026 ("very simple and easily understandable"). As they read it on the card: "Each way to shop once. A section appears only when it has something in it, and nothing looks tappable before it works. For shops, one list of what to do now, in words like « Problèmes à régler »."

Nothing new is drawn, and no command, permission or read changes. One route is added, `/mes-zones`.

## The buyer's Accueil (B04)

Before: a search field and « Trouve-moi ça », both opening the same page; Le Prix du Jour and Les bons plans twice each; three sections that said there was nothing; a card that answered no touch.

Now, in one screen:

1. the greeting and « Mes 3 zones », which opens where they are changed (Mes préférences; a guest's zones on the phone), over the tabs (`app/mes-zones.tsx`), so Back returns to Accueil. It looked like a link and did nothing;
2. a pickup due today, when there is one (ux §05), without the badge its heading repeats;
3. **Trouve-moi ça**: « Les boutiques cherchent pour toi. » and its button;
4. **« Bientôt »**: Le Prix du Jour and Les bons plans, each its name and its line from Bienvenue, in words alone. Nothing there answers a touch, since it would open a page with nothing in it. Each becomes a card with its stage (3, then 6 and 7).

- **The search field goes, not the button.** Nothing could be typed in it: a touch opened Trouve-moi ça, whose first page has the real field. « Trouve-moi ça » is Home's one search (T66, FQ52).
- **Les Plans d'offre, Les Plans d'achat and Le Prix du Jour** come back under the three ways, in that order (T53), when each has something to show (Stages 3, 6 and 7). The two plans' empty states stay in the tab Bons plans.

## Espace Pro's Accueil (M04)

Before: « Tableau de bord », « À traiter », « Actions commerciales », « Exceptions à vérifier »; « Répondre aux recherches », which opened the tab just below.

Now one list, « À faire maintenant »:

| Before | Now |
| --- | --- |
| Retraits en attente · 2 | 2 réservations à remettre |
| Ventes contestées · 1 | 1 réservation contestée, à ne pas remettre |
| Exceptions à vérifier · 1 | 1 problème de stock à régler |
| Demandes sans réponse · 3 | 3 demandes sans réponse |
| Offres à reconfirmer · 1 | 1 offre à reconfirmer |

- « Réservation » is the word on the card, in the search and on the buyer's phone, so it's the one word here, and on Ventes when a filter is empty (« Aucune réservation à remettre. »). « Retrait » also means cash taken out from mobile money.
- With nothing to do: « Rien à faire pour le moment », and, for someone who sees all three kinds, « Les réservations à remettre, les problèmes à régler et les demandes sans réponse apparaîtront ici. »
- The time of the last refresh shows with a copy kept (T52): under it while it's read again, in the panel offline or after a failed read. A page just read no longer says it.

**For someone whose only task is the counter** (Caisse): « Réservations à remettre », the next three, « Voir toutes les réservations à remettre » when there are more, and « Rechercher une réservation » held above the tabs. « Votre comptoir », « Vérifier un retrait » and « Voir les ventes de la boutique » go. The same button on Ventes, « Ouvrir le comptoir », takes the same words: it opens the search by reference. A card without its badge no longer says its state to a screen reader either: the title has said it.

## Mes réservations (B22)

The cards Accueil shows are this list's too. Under « À retirer » each repeated « À retirer » in a badge, and a buyer with one reservation read an empty history under it.

Now the heading says it once, and « Historique » comes when there's something in it. With no reservation at all, one card says so.

### When each ended (`app/st2-ended-dates`)

F05 of handoff 4's part 5 says « terminée le … » on every past reservation. Only an expired one could: the list gave no other date. `ReservationSummary.ended_at` does since the api lane's `api/st2-reservation-dates` (`docs/plans/stage-2-reservation-dates.md`).

- **« Terminée le 1er décembre à 16:20 »** on each, whatever ended it: its badge says how (« Retirée », « Annulée », « Clôturée », « Réservation expirée »). No new word.
- **The last ended first,** as the server's list now gives them, so the dates read in order.
- **One that lapses while the page is open** says its deadline, as before (T1), and heads the history; two of them keep the order the next read gives.
- **A copy kept offline from before** says no time for one collected, cancelled or closed, never its deadline in its place; an expired one's deadline is when it ended. The phone keeps this one more field of the buyer's own reservation, and `tests/my-reservations.test.tsx` still names what it never keeps.

**Tests:** `tests/reservation-words.test.ts` "a card to collect says what the counter collects and until when; an expired one when it ended; none its reference"; `tests/my-reservations.test.tsx` "Moi's Mes réservations lists À retirer apart from the history; each card says what F38 draws"; `tests/api-shapes.test.ts` "the buyer's reservations are read as the contract gives them…".

**The fresh review** (23 December 2026: no must-fix, 2 should-fix and 5 nits, all fixed or answered): a test gave an expired one the same instant twice, so it couldn't fail; this section said an old copy never uses the deadline, which an expired one does, rightly; the cancellation and the lapse on screen now check the date they say; the history's order by `created_at` could show the new dates out of order, so the api lane gives it by `ended_at`. Its own review saw two that lapsed on screen swap at the next read: sorted by their deadlines now.

## What doesn't change

- **T20:** a line only for a right held now, only above zero; a count not read is never a zero; Finance reads that nothing waits, and nothing is asked of the server. The cashier keeps five tabs until FQ104 is answered.
- **KD11's order:** what to hand over, what to put right, then the requests.
- **T8, T13:** counts alone in the owner's list; no code, no buyer.
- **T66:** Home's one search starts Trouve-moi ça and nothing else; Le Prix du Jour and Les bons plans keep their own.
- **T53:** the pickup due first, then the greeting's page in its order. A pending payment comes with paid campaigns.

## Screens

`B04-peu-d-offres`, `B04-donnees-anciennes`, `B04-retrait-du-jour`; `B22-mes-reservations`, `-historique`; `M04-tableau-de-bord`, `-complet`, `M04-rien-a-traiter`, `M04-hors-ligne`, `M04-indisponible`, `M04-chargement`, `M04-finance`, `M04-caissier`, `-bas` (three, and more waiting), `-rien`, `-hors-ligne`; `M16-a-remettre`, `M16-remis`, `M16-contestes` for the button's words. `B04-peu-d-offres-bas` goes: the page has no second half.

To say on the founder's card: the search field is gone, since it opened the same page as the button; Le Prix du Jour and Les bons plans are under « Bientôt », without a touch, until each works.

## Tests

`tests/home-words.test.ts` (each line, one and several, its order and its right), `tests/pro-home.test.tsx` (the flows: the owner, a clerk, a manager, Finance, the cashier; offline; a failed read; a right lost or given), `tests/screens.test.tsx` (« Accueil says each way to shop once »), `tests/moi.test.tsx` (« Mes 3 zones »), `tests/mine.test.tsx` and `tests/routes.test.tsx` (Trouve-moi ça, the tab Bons plans), `tests/my-reservations.test.tsx` (a pickup due today).

## Review

One fresh subagent read the whole change before its first commit: 1 must-fix, 6 should-fix, 9 small points.

- **Fixed:** the time of a copy kept while it's read again; « Mes 3 zones » left Moi open on another page; two words for one reservation; « contestée » now says what to do; Accueil's offline sentence; Les bons plans' card led to an empty page; the screen reader's words; the empty lines' order and their « retraits » and « recherches »; tests that couldn't fail.
- **Left for part 7:** the stock list opened by « problème de stock à régler » says « Manquant », and lists by name. It gets one word for both, with the lines to put right first.
- **To look at in the screenshots:** at 320 points and 200 %, the cashier's held button above two rows of tabs.
