# Espace Pro's Accueil: what waits, and the clients' requests themselves

Branch `app/st6-pro-home`, the second of the five parts of `docs/plans/stage-6-app-pro-sales.md` (ADR-108). Sources: the founder's words of 31 December 2026, 21:57 UTC, and their « Build it as drawn », 22:11 UTC; ux §16, M04 to M06, M09; spec §5, §6, §18; T1, T7, T8, T14, T20, T51 to T53, T65, T66; ADR-067, ADR-094.

## What was wrong

A shop read « 3 demandes sans réponse » on Accueil, pressed it to open another tab, Demandes, and found the requests there under a second title and a sentence. The ones it had answered stayed in that list among those that waited, and were a third time in Offres, over or under the Plans d'offre. The prices asked for were a section of their own over it.

## What changes

1. **Accueil says what to do** (`src/pro/HomeFlow.tsx` `BranchHome`, `src/screens/ProHome.tsx` `Dashboard`). « À faire » keeps its lines, only those with something behind them: reservations to hand over, a question from Mon Bro, a problem, an offer to confirm again, prices to confirm. « Demandes sans réponse » and « prix demandés » leave it.
2. **« Demandes de clients » is under it,** a card each (`src/pro/requestWords.ts`): the product and its photo, « 1 article · Neuf · Wi-Fi » or « 2 clients demandent votre prix », « Répondre avant le 9 décembre à 10 h ». The first to answer is first, by the server's time (T1). One that's paused comes after, with its badge, then a price every buyer already has, which can be taken back from there.
3. **« Mes réponses »,** a link under them (`src/pro/OffersFlow.tsx` `MyAnswers`): the branch's private offers, as Offres listed them, each card one way in with one amount and one time.
4. **The Demandes tab goes.** Its pages are under Accueil (`app/pro/accueil/`), where Back returns. Offres keeps the Plans d'offre alone, until part 3 makes it part of Produits.

Each kind of request is read only for a role that may answer it (T20): `answer_requests` for the private ones, `confirm_prices` for the prices asked for. When one of the two can't be read, the page says which, and still shows the other. A copy kept offline says when it was read, the oldest of its parts (T52). The cashier's Accueil and Finance's are as they were. Nothing changes on the server, and no field is read that wasn't.

## What a shop no longer finds there

- A request it has answered, that ended or expired isn't in the list any more. Its answer is in « Mes réponses », with its state.
- The pages « Accès aux demandes refusé » go: a role that answers no request sees none, and an address to one opens Accueil.
- A request it only wrote to, without an offer, is no longer reachable once it ends or expires: the conversation can't be read again there. Nothing can be written in it by then. The server's list doesn't say which requests have a conversation, so the page can't keep them.
- Someone who sells without managing (« Vente ») finds their answers in « Mes réponses » and no longer in Offres, which holds the Plans d'offre of the owner and the managers.
- The way from an empty Demandes to « Mes produits »: it's in Boutique.

## Tests

`tests/pro-home.test.tsx` (the lines, the requests under them, one kind unread, read again as the page shows), `leads` (the order, one that expires with the page open, none planted anywhere, another branch's), `answer` (the prices asked for), `offers` (« Mes réponses »), `shop-plan` (Offres with the plans alone, a copy that can't be read again never says « Aucun »), `lead-thread`, `threads`, `server-down`, `pro`, `screens`, `lab`, `asked-words`.

## States

New: `M04-tableau-de-bord-complet-bas`, `M04-aucune-demande`, `M04-demandes-indisponibles`, `M06-aucun-plan`, `M06-mes-reponses`, `-aucune`, `-hors-ligne`. Drawn again: `M04-tableau-de-bord`, `-complet`, `M04-prix-a-confirmer`, `M04-rien-a-traiter`, `M04-hors-ligne`, `M06-plans-d-offre`. Retired: `M03-acces-refuse-demandes`, `M05-aucune-demande`, `M05-liste`, `M05-liste-etats`, `M05-liste-moins-cher`, `M05-liste-hors-ligne`, `M06-aucune-offre`, `M06-offres`, `M09-prix-demandes`, `M09-deux-produits`.

## After the independent review

One fresh reviewer: no leak, nothing that must be fixed; four points that should, four small ones. Fixed, each with a test where there's behaviour:

1. **Offres told a sales clerk that offers belong to « les rôles qui peuvent répondre aux recherches »,** which they are. It says who creates the Plans d'offre.
2. **Yesterday's requests showed with no time while they were read again,** once the counts had come. The line « Dernière actualisation » stays until every part is fresh.
3. **After a full outage, « Réessayer » read the counts alone.** It reads everything.
4. **A conversation without an offer can't be reached once its request is over.** It can't be fixed here; said above.
5. The failed kind is the one named; an offer's « Revenir à l'accueil » never stacks a second Accueil; words left in comments and tests.
