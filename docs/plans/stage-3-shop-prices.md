# Stage 3, app: Confirmer mes prix (M08)

`app/st3-shop-prices`, slice 3 of `docs/plans/stage-3-app.md`. A shop says each day which of its prices still hold; without that, no buyer has anything to compare. Spec §6, cat §9.2, ux §16; handoff 6's two frames of M08 and the differences D1, D2, D12 and D13 of `docs/design/handoff-6/check.md`.

## What a shop sees

**Boutique** gains « Confirmer mes prix », beside « Mes produits » and « Stock de la boutique », and Accueil's « À faire maintenant » gains « 2 prix à confirmer », last, which opens it.

**One list,** a line per product the branch sells new and Mon Bro follows: the product, its last price, and one short line, « En stock · visible jusqu'à demain à 08:10 » or « En stock · expiré aujourd'hui à 08:40 ».
- **To confirm what holds,** tick the lines and press the one button, which counts them: « Confirmer les 2 prix ». « Tout sélectionner » ticks every line that has a box. Nothing is ticked at first, and the amounts stay in view.
- **To change a price,** « Modifier » opens its line: « Votre prix », « En stock » or « Indisponible », « Enregistrer », « Annuler ». It goes at once and alone.
- **A first price** is « Ajouter un prix »: an amount, with nothing to take down.

**What has no box** is what confirming again wouldn't settle (ux §16, "Treat unavailable variants separately"), so « Tout sélectionner » never puts it back on sale:

| The line says | What's done there |
|---|---|
| « Aucun prix » | « Ajouter un prix » |
| « Indisponible » | « Modifier » |
| « Retiré par Mon Bro : en boutique, le prix n'était pas celui-ci. », or « … ce produit n'était pas disponible en boutique. » (FQ120) | « Modifier » |
| « Indisponible dans Mes produits : les acheteurs ne voient pas ce prix. » | « Voir Mes produits » |

A counted product with no free unit keeps its box and says « Aucune unité libre dans votre stock : les acheteurs ne voient pas ce prix. » (FQ111): the price may still be the right one tomorrow.

**The outcome** stands over the button: « 2 prix confirmés. 1 prix reste à vérifier. » A line refused because a colleague changed it shows as it is now, says « Ce prix a changé entre-temps. Vérifiez-le. », and isn't ticked.

**When none of the shop's prices reaches buyers** (the activity isn't open or permitted, the branch is suspended or not yet public, its zone is closed), the page says why once, and the list is there to read. No line says until when buyers see it: they don't.

**Order.** What's to settle first (withdrawn, expired), then what buyers see, the soonest over first, then what's unavailable, then what has no price. The lines keep the place they had when the page showed, so nothing moves under a finger; each visit and each new day places them again. Above ten products, the list shortens as one is typed, and what's ticked stays in view. A confirmation takes fifty lines: past that the other boxes are held, « 50 prix au plus à la fois. » stands over the button, and « Tout sélectionner » takes those past their time first.

**Offline,** the list as last read with its time, each price judged by the clock, and everything held.

## The rules it keeps

- **T1, T2:** a price counts until its last instant, 24 hours after its confirmation, by the server's time moved on by the phone's clock between two reads (`useServerNow`). A line turns « expiré » while the page is open. Yesterday's price is never sent unless its line is ticked.
- **T20:** `confirm_prices` at the active branch (owner, manager, sales clerk), or F11's refusal in words, with nothing read. The branch's name is in the header, and another branch chosen is another page: nothing ticked or typed follows.
- **T54:** each send is one command. The same lines go under the same key until the server answers, so a second press after a lost answer confirms nothing twice. After no answer the list is read again: if it says what was sent, that's the outcome.
- **Nothing is written over unseen.** A ticked line goes at the version it was ticked at, and an open one at the version it was opened at: one changed meanwhile is refused by the server and shown as it is now.
- **A tick is put on an amount, for the day.** Once the line's version or the branch's day changes, the tick is gone.
- **The clock never goes back.** The answer to a confirmation changes its lines in the copy kept, and neither the server's time it holds nor when it came.
- **T51:** opening a line takes the reader to its field, and closing it brings the reader back to « Modifier ».
- **T8, T9:** `ownPrice` keeps nine fields of the server's line and nothing else; the phone keeps the list alone (`["branch", "*", "prices"]`), and drops it as soon as the right is lost.
- **T47, T48:** vous; amounts and times by the shared formatter.
- **T66:** no request, offer or plan on the page.

## The contract

`listBranchPrices` and `confirmBranchPrices` (the api lane's first contract pull request of Stage 3), and `prices_to_confirm` among Accueil's counts. A confirmation takes 1 to 50 lines, each answered on its own.

## A reservation from no request

The api lane's contract, part 3, will let a buyer reserve at a day's price or at a private answer. That reservation comes from no request and no offer, so its `intent_id`, `offer_id` and `offer_version` will be absent together, and its receipt states no warranty. The app has to read both before the contract may say so, which is why this comes with M08, the first of the slices:
- `src/api/shapes.ts` accepts the three ids together or none, never some of them; `src/api/reservations.ts` and `src/api/receipt.ts` keep a reservation without them and a receipt without `warranty_months`;
- Ma réservation then offers no « Voir la conversation » and no « Reprendre ma recherche », and a support case links to no request (`src/requests/ReservationFlow.tsx`, `src/requests/CaseFlow.tsx`);
- Mon reçu has no « Garantie » row where none was stated (`src/requests/receiptWords.ts`).

Nothing changes for a reservation made on an offer, and today's server still sends them all.

## Words that no frame carries

Handoff 6 drew the two main states. The rest is in the frames' own manner, for the founder to read in the pull request:
- « Aucun prix à confirmer », « Mon Bro suit le prix de certains produits neufs. Ceux que vous vendez apparaîtront ici. », « Voir Mes produits »;
- the lines of the table above, and « Aucune unité libre dans votre stock… »;
- « Le Prix du Jour n'est pas encore ouvert pour cette boutique », « Cette boutique n'est pas encore autorisée à publier ses prix », « Cette boutique est suspendue », « La zone de cette boutique n'est pas encore ouverte », « Cette boutique n'a pas encore sa page publique », each over « Les acheteurs ne voient pas vos prix, et vous ne pouvez pas en confirmer pour le moment. »;
- « Indisponible dans Mes produits. » where the product has no price;
- « Produit indiqué comme indisponible. », « … n'est plus dans votre liste de prix. », « 50 prix au plus à la fois. »;
- the refusals: « Pas de réponse : ce n'est peut-être pas enregistré. Réessayez. », « Ce prix a changé entre-temps. Vérifiez-le, puis enregistrez de nouveau. », « Rien n'a été enregistré. Vérifiez vos prix, puis recommencez. », « Vous ne pouvez plus confirmer les prix de cette boutique. ».

## Screens

`M08-confirmer-mes-prix` and `M08-modifier-un-prix` beside their frames; `M08-prix-coches`, `-premier-prix`, `-indisponible`, `-confirmation-partielle`, `-longue-liste`, `-aucun-produit`, `-pas-ouvert` and `-hors-connexion` from the components; Boutique's and Accueil's with their new line. Each at 390 and 320 points and at 200 % text.

## Tests

`tests/prices.test.tsx` (the page as a person uses it, over the fake API), `tests/price-words.test.ts` (where a line stands, what may be ticked, the order and the words), `tests/api-shapes.test.ts` (the contract's own examples, and lines that don't agree with themselves refused), `tests/api-cache.test.ts` (what the phone keeps, and loses with the right), `tests/home-words.test.ts` (Accueil's line), and the Lab for every state.

## Review

One fresh subagent read the whole change before its first commit (24 December 2026, 03:41 UTC): 2 must-fix, 4 should-fix, 5 small, all fixed, each with its test.
- **The page's clock went back after a confirmation** while the list couldn't be read again, so a price past its 24 hours read « visible » once more (T1, T2).
- **An open line was sent at the version last read,** so a colleague's change made meanwhile was written over without a word, and a withdrawn price put back on sale.
- **Above fifty products,** « Tout sélectionner » took the same fifty twice and left the last ones past their time.
- **After a lost answer,** « Pas de réponse » stayed over a list that said it was done.
- **A line stayed open** once the shop's prices were switched off.
- **The tab keeps the page,** so yesterday's outcome, ticks and order were still there the next day.
- **The rest:** « Indisponible » broken at 320 points; the reader's focus lost as a line opened and closed; the fifty-first tick that did nothing and said so far away; a product without a price said to have one buyers don't see; a test that claimed the refusal of a right gone without trying it.

A second fresh subagent read the part about a reservation from no request on 24 December, and followed every use of a request, an offer and a warranty through the app: no must-fix, two small points, both fixed (two assertions that could not fail, two comments that still said a warranty is always there).
