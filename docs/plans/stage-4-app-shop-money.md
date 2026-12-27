# Stage 4, app slice 4: a shop's money (M18 / Vue d'ensemble, M18 / Bloqué)

Branch `app/st4-shop-money`. The stage's plan is `docs/plans/stage-4-app.md`: this is its section 4, row 4. Written on 25 December 2026 on the api lane's draft of the contract's second part, and corrected with what was built.

**Sources:** ux §16 (M18), §17, §22; spec §16, §18, §20; T6, T7, T9, T13, T14, T20, T34, T38, T41 to T44, T47 to T54; A13's app part. Frames: handoff 7's F08 and F09, with D1, D3 and D7 of its check (`docs/design/handoff-7/check.md`).

**What it needs from the api lane:** the second part of Stage 4's contract on `main` (`api/st4-contract-shops`): `getBranchFinances`, `listBranchPayouts`, `listBranchBlockedSales`. The server answers them once its own slices are in; until then the app reads the contract's mock.

## What a shop sees

- **The way in.** In Ventes, one line, « Argent de la boutique », for whoever may follow the branch's money: its owner and its finance role (T20). It's there with no sale to hand over too. The finance role has no sale to hand over, so Ventes itself is that page, and Accueil, which said there was nothing to do, gives the line.
- **« Argent de la boutique ».** Two totals. « Fonds confirmés auprès du prestataire » is what the partner still holds of the shop's, with what it's made of: « Prêt à verser », « En cours de versement », « En attente », « Bloqué ». « Montant réglé » is what the partner says it paid, with each payout's day: the latest ten, then « Versements précédents ». Apart, what isn't the shop's: « Plans d'offre en cours », « À rembourser aux clients ». A line at 0 isn't drawn; the two totals always are, once there's a sum anywhere.
- **What the shop has to give back** (FQ128: a dispute decided for the buyer once the shop was paid) comes before the totals, because it's the one thing here that waits for the shop: « À rendre au prestataire », its sum, « Cet argent vous avait déjà été versé. », and for each sale « Référence à donner : R6YB-2KVN ». A finance role, who can't open the case, learns it here.
- **« Bloqué »** opens each blocked sale: the product, its amount, when it was collected, its reference, and why. What blocks every sale at once is said once, over them, and on the first page too.

| Why | Words |
|---|---|
| `dispute` | Un client a signalé un problème. |
| `partner_difference` | Mon Bro vérifie cette vente avec le prestataire. |
| `refund_open` | Un remboursement n'est pas encore terminé sur cette vente. |
| `account_not_verified`, every sale | Les versements attendent que votre compte de versement soit prêt. |
| `shop_restricted`, every sale | Les prochains versements de cette boutique sont suspendus pour le moment. |
| one a later version adds | Mon Bro vérifie cette vente. / Mon Bro vérifie vos versements. |

- **While something holds every payout,** nothing says « Peut être versé 48 heures après le retrait. ».
- **Nothing for the shop yet:** « Aucune somme à vous verser pour le moment. » in place of the totals, whatever is said of its account: slice 5's line will say that.
- **Offline.** The page as last read, with its hour; while it's read again too. When the connection is there and the server fails, it says « Service indisponible », not « Hors connexion ». Opened offline, it says it needs the connection, and comes with it.
- **Another role:** « Accès à l'argent de la boutique refusé », and nothing is asked of the server.

## How it's built

- `src/api/shopMoney.ts`: the reads, their fields listed one by one (T9). The sums and the payouts are read together, with `state=paid` alone, and a payout without the partner's time isn't there, whatever is answered (T34). **The app adds, takes away and checks nothing** (T38): sums that wouldn't add up are shown as sent. A list longer than fifty pages of a hundred fails, rather than pass for all of it.
- `src/api/shapes.ts`: the guards. `src/api/cache.ts`: both reads go when the right to read them goes. `src/api/keys.ts` keeps neither on the phone (T14).
- `src/pro/moneyWords.ts`: every word; « Aujourd'hui » by the server's time now, not the last answer's (T1). `src/pro/MoneyFlow.tsx`: the two pages, read again each time they show, because nothing else tells the app that a payout left. `src/screens/Money.tsx`: `MoneyPage`, `BlockedPage`. Routes: `app/pro/ventes/argent.tsx`, `app/pro/ventes/bloque.tsx`.
- **D7:** the chevron stands beside « Bloqué », so that the amounts keep one column. **D3:** the way in is a link with its chevron, as the app's other lines. **D1:** Espace Pro's five tabs stay.

## Not in this slice

« Compte de versement », under F08's lines, comes with slice 5. « Voir le dossier », on a blocked sale, comes with slice 6a: the finance role reads why a sale is blocked and never gets a way into its case. Nothing here pays, gives money back or asks for a payout (T43).

## Words no source gives

For the founder to read in the pull request: the names in F08 and F09, already in the stage's plan; and, new here, « Un remboursement n'est pas encore terminé sur cette vente. » (the stage's plan had « est encore en cours »: a refund not sent yet isn't under way, T41), « Les versements attendent que votre compte de versement soit prêt. » (it had « Votre compte de versement doit être vérifié. », untrue during a new account's 72 hours, and when none was given), « Versements précédents », « À rendre au prestataire », « Cet argent vous avait déjà été versé. », « Référence à donner », « Mon Bro vérifie cette vente. », « Mon Bro vérifie vos versements. », « Aucune somme à vous verser pour le moment. », « Aucune vente n'est bloquée. », « Pas encore retiré », « Impossible d'afficher l'argent de la boutique », and the refusal's two sentences.

## Tests

- `tests/money-words.test.ts`: F08 and F09 line by line; sums that don't add up; lines at 0; every reason, and that none says money left or came back.
- `tests/shop-money.test.tsx`: the flows over the fake API: the way in for the owner and the finance role; the manager, the clerk and the cashier refused with nothing asked; another branch, whose page shows nothing of the last one's; the right taken away; the simulation's label by the answer alone; offline read and never read; each read failing; a payout the partner hasn't confirmed; more than a hundred payouts, and a list that never ends; nothing kept on the phone, and planted values nowhere.
- `tests/api-shapes.test.ts`: the contract's examples, and answers refused.
- `tests/api-cache.test.ts`: both reads go with the right to read them.
- `tests/pro-home.test.tsx`: the finance role's Accueil, which still asks the server nothing.

## The Lab

16 states: Ventes with the line; the page: as drawn, everything blocked, money to give back, a payout a day with totals of seven and eight figures, nothing yet, opening, failed, offline, the server failing, read again, never read; « Bloqué »: as drawn, every sale, none; the refusal. `M04-finance` changes.

## After the independent review

One fresh subagent read the whole slice, with throwaway tests over the fake API. Two must-fix, five should-fix, five small. It found no leak between branches, roles or accounts, and no sum worked out by the app.

- **Must-fix, fixed:** « Peut être versé 48 heures après le retrait. » was said under a hold on every payout.
- **Must-fix, fixed:** « Aujourd'hui » was judged by the last answer's own time, so a page read at 23:30 still said it after midnight. The server's time now decides, as on the buyer's pages.
- **Old sums had no date while they were read again:** they have Accueil's line for it.
- **« Votre compte de versement doit être vérifié. » wasn't true in two of the three cases the contract gives it:** new words, and no such sentence before there's any money.
- **A payout a day made the list endless, and past 1,000 it was cut without a word:** ten drawn, the rest at a press, none cut.
- **Two guards had no test** (the reads that go with the right, and a refusal with the page open): they have one each.
- **A million francs was wider than the page at 200 % text:** both totals are a size smaller then; `M18-nombreux-versements` shows it.
- **Small, fixed:** F08's labels in ink again; « Aucun paiement en ligne » said to a shop whose customers were all refunded; a payout's reference kept for nothing; « Bloqué »'s own room on Android; « Hors connexion » when only the server failed. That last one stands on Espace Pro's other pages, whose shared panel can now tell the two apart: a follow-up of its own.

## The follow-up: « Service indisponible » on every page of Espace Pro

`app/st4-server-failed`. A page shown as last read said « Hors connexion » whenever it couldn't be read again, though the phone was connected and the server had failed; six pages said nothing at all then. One rule now stands behind that panel wherever it's drawn, `staleOf` (`apps/mobile/src/pro/ProductsFlow.tsx`):

- the phone is offline, or a read couldn't leave it: « Hors connexion », as before;
- the connection is there and the server didn't answer: « Service indisponible »;
- either way, when the page was last read, and « Réessayer ».

It covers Accueil and the cashier's, Demandes, « Prix demandés », Offres, Ventes, the reservations, the shop's money, a conversation, Mes produits, a proposal, « Confirmer mes prix », the stock, an article, Boutique and a clerk's, « Mon dossier », the shop's card, its hours, its team and its preview. No new word, no new state: the panel is M18's.

**An article whose history never came** said « Rien d'enregistré pour le moment. », which nobody knew (T53). It shows no history then, and says once that the service didn't answer.

`tests/server-down.test.tsx` opens each page, then reads it again with the server down, then with nothing arriving; Boutique at each state of its file; and the pages made of two reads with one of them alone failing. Five deliberate faults (the rule's `every`, and each second read left out) were each caught by the test meant for it.

**After the independent review** (one fresh subagent, with deliberate faults): one must-fix (a proposal's page still said « Hors connexion »), three should-fix (the pages that said nothing, one read failing alone without a test, the article's two panels), comments. All fixed.

## The same, on the buyer's side

`app/st4-buyer-failed`. Five of the buyer's pages said nothing when they couldn't be read again because the server had failed: Mes recherches, Mes réservations, « Ma réservation », a conversation and a suggestion. A buyer waiting for an offer or a reply, or about to leave for the shop, then took an old page for the present one.

- **Four have the panel of « Hors connexion »** with « Service indisponible » (`Stale`'s `failed`, `apps/mobile/src/screens/Stale.tsx`), the time of the last answer and « Réessayer ». « Ma réservation » has its own, « Impossible de charger ta réservation »; its pickup code stays on screen, as before (FQ50).
- **What works without the page stays:** « Créer une recherche » is there while the phone is connected. What's new on each request isn't, as offline: it's of the moment.
- **Accueil isn't changed.** Its prices say themselves when they're old or couldn't be loaded, and the day's pickup opens « Ma réservation », which is read again and says so.
- **Mes préférences isn't either:** what it shows is what the buyer chose, and a save that fails says so.
- **A conversation whose older messages don't come** says it by the same panel, until the next answer; nothing said it before. In Espace Pro too.

**Mes économies and Mes favoris** said « Impossible de charger les prix ». They say « Impossible de charger tes économies » and « Impossible de charger tes favoris » (two new sentences, on the model of « Impossible de charger tes paiements »); Mes économies no longer says that prices have expired.

One new Lab state, `B08-service-indisponible`. Tests in `tests/server-down.test.tsx`.

**After the independent review** (one fresh subagent, with probes and deliberate faults): two must-fix (the Lab's list, a type), three should-fix (a conversation's panel that came and went with its older messages, « Ma réservation » that said nothing, two untrue sentences here), small points. All fixed but two, left as they are offline too: « Réessayer » shows nothing while it reads, and a first message whose first read fails has the panel without a time.

## Read against the server's own answers

`app/st4-shop-money-words`. The api lane's slice 8c (`api/st4-shop-finances`) answers M18's reads. It gave 35 sample answers, taken from its payment world. The 29 the app reads went through its guards (the other six are single payouts, `getBranchPayout`, which it never asks for), and the pages that read them were drawn as the owner, and as the finance role where it has its own answer: nothing yet, waiting, being prepared, sent, paid, everything at once, a payout the partner contradicts, one it refused, a suspended branch, and the account in each of its states. All fit. Three sentences said more than the server knows:

- **`partner_difference`** is any disagreement between Mon Bro's record and the partner's, or an answer still to be asked: a payout refused then said paid, for one. It isn't always a sum. « Le prestataire indique un autre montant. Mon Bro vérifie. » becomes « Mon Bro vérifie cette vente avec le prestataire. ». F09 of handoff 7 draws the old sentence; its frame stays as delivered.
- **`shop_restricted`** is also a branch Mon Bro suspended, and a shop not approved yet. « Les versements attendent la fin de la restriction de votre boutique. » becomes « Les prochains versements de cette boutique sont suspendus pour le moment. »: true of the three, no end is promised, and a payout that left before (« En cours de versement ») isn't stopped.
- **A refused payout account** is also one the partner couldn't pay: `docs/plans/stage-4-app-payout-account.md` has its words.

Nothing else changes: no read, no sum, no right. A payout the partner refused is never under « Montant réglé », and the finance role still gets no way into a sale's case (T20, FQ71).

**After the independent review** (one fresh subagent, against the server's code): no must-fix, two should-fix. The suspension's first wording denied a payout already sent, hence « prochains ». The refused account's sent an owner to check a name that may be right, spoke of « Le propriétaire » to the owner, and no longer said that payouts wait. Five small points in these documents. All fixed.

## A part of the money given back

`app/st4-debt-left`. The api lane's slice 8d (`api/st4-paid-decisions`) fills what a shop owes once a sale already paid out is given back to its buyer (FQ128). Its 21 sample answers, the buyer's and the shop's, went through the app's guards and their pages were drawn: just decided, Mon Bro asking about that money in the resolved case, a part of it back, all of it back, the refund confirmed, the shop's appeal. All fit, and all read right but one moment: a part back. « Argent de la boutique » said what was left, while the case and its line in « Assistance » still said the whole sum. By the code, two debts would have had the same fault, their lines adding up to more than the total.

- **The server says what's left of each debt** (`left_xof`, asked for here: the app takes nothing away, T38). Since `app/st4-left-required`, a debt without it is refused as an answer the app can't read: the page says so and offers to try again, and never shows the whole sum in its place.
- **The case:** « Encore 6 000 F CFA à rendre au prestataire, sur 10 000 F CFA » once a part is back; the whole sum before, its day after (T34), both unchanged. Its line in « Assistance », and each sale's under « À rendre au prestataire » when there are several: what's left.
- **Two new Lab states,** `M19-decision-argent-rendu-en-partie` and `M18-argent-a-rendre-deux-ventes`, built from the components.

**After the independent review** (one fresh subagent, with 11 deliberate faults): no must-fix, one should-fix (an answer that contradicts itself, such as nothing left and no day of return, was shown: it's refused now), small points (two debts were never drawn; a comment and a sentence here). All fixed.
