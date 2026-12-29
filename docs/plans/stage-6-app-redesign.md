# Stage 6, app lane: the Plans d'offre, redesigned

Branch `app/st6-plans-redesign`, then `app/st6-plans-words` (« Simpler still », below). The founder, 29 December 2026: « I want bon plans to be redesigned »: today's pages look « more like a technical database interface than a modern shopping application », repeat prices, and one says that the buyer's participation is cancelled « while still displaying Je participe as its primary action ». Two mockups came with it, kept in `design/reference/screens/founder-plans-d-offre/`; their products, amounts and photos are illustrative. ADR-086 says what is decided and what gives way.

## What a buyer sees

- **The cards** (Accueil B04, « Les bons plans » B15, a shop's page B31): the photo, the product, the shop and its zone, « Prix de départ : 15 000 F » with its amount crossed out, one price (« 14 000 F dès 3 acheteurs »), « Peut encore baisser à 12 500 F », « 0 sur 10 acheteurs confirmés » with a bar, « Fin le 1er janv. », « Voir le plan ». Nothing about deposits, refunds or steps.
- **Accueil** (B04), as the first mockup draws it: the wordmark, « Gounghin + 2 zones » and « Bonjour Ben, »; « Qu'est-ce que tu cherches ? », which starts Trouve-moi ça as « Trouve-moi ça » did (T66), its field ready to type in; « Les bons plans »; « Le Prix du Jour » as three cards side by side, each its photo, « Dès 14 000 F », « Confirmé aujourd'hui à 08:40 » (T4) and « 3 boutiques ». A payment being checked and a pickup due today still come before the search (T53). At large text the prices are lines, as they were.
- **The plan's page** (B16): « Partager » in the bar at the top; the photo; « Prix de départ : 15 000 F », crossed out, then one large price on a pale green ground, « 14 000 F dès 3 acheteurs », with « Peut encore baisser à 12 500 F » under it; how many have paid, with « Encore 3 acheteurs pour débloquer le plan. »; « Plus on est nombreux, moins on paie » with the steps from the plan's minimum, the last one, « Meilleur prix », on pale sunshine; its end and the collection; what comes back; the conditions on their own page. « Acompte : 2 500 F » and « Je participe » at the foot.
- **Once enough have paid**: « Minimum atteint », « prix provisoire » beside the price, « Prix actuel » on the step reached, « Encore 2 acheteurs pour passer à 13 000 F. ». A plan of one price has no steps, and « Encore … » and « Peut encore baisser à … » are said only while they may still happen. The page is read again every half minute, as before: the bar then fills and the price comes in softly.
- **« Confirmer ma participation »** (B17): what is paid now, alone and large; the highest price and the most that's left to pay; what becomes of the deposit; when and where to collect. Then the way to pay, until when to leave, and the box.
- **« Ma participation »** (B20): that they take part, what they paid, the most that's left, and « Partager pour payer moins ». « Annuler ma participation » stays quiet, last.
- **A participation that's cancelled** has a page of its own: « Participation annulée », « Ton remboursement est en cours. », the amount, the refund's state, « Suivre mon remboursement », and the product as the way to the plan. There, coming back is « Participer de nouveau »: a new review, new amounts, a new box, a new payment.
- **A plan's end** (B21) is built from the same parts.
- **Several photos** on a plan's page are large, side by side, the edge of the next one in view; each is loaded as the row comes near it (T52), and opens large. They take the room of one, so the price stays where it was.
- **A shop's form** (M13): its first price says « À partir de 3 », the minimum typed on the page before, where it said « 1 »; said in words from the minimum, it's still the first; and « Refaire un plan avec ces prix » leaves out an older plan's price for fewer buyers than that.

## The highest price

« 1 à 2 acheteurs · 15 000 F » contradicts a minimum of three buyers: nobody can ever pay it. The server takes it out (the api lane's ADR-085): a plan's highest price is the one at its minimum, and its steps start there. This branch merges after it. The app draws its steps from the minimum whatever the server sends, and never says a price the server didn't. A plan published before that, whose maximum is above its first step, says « Prix maximum », without « si le plan réussit ».

## How it holds

- **T28, amended by ADR-086.** The provisional price is always with its maximum: « Maximum : 14 000 F » under it, on a card as on the page. While they're the same, no figure is written twice: « Peut encore baisser à … » is under it, or, when it can't, « maximum » is beside it. A card whose price is still the highest one says from how many buyers it is, and by ear that it's the maximum. What is paid now is on the page and at checkout, no longer on the cards.
- **T30, T36, T37.** The count is confirmed payments. No step is called the price now before enough have paid. « Prix final » is said of a plan that succeeded alone.
- **T33.** The box names the maximum, starts empty, and is emptied when an amount or a term the page shows has changed. The price now isn't on that page any more, so somebody else's payment no longer empties it. The last instant to leave the plan does: the page is read again then.
- **T34, T41.** « Montant remboursé » and « Confirmé » are said on the partner's word alone. Before it, the words are « Ton remboursement va partir » or « est en cours ».
- **T35.** A payment still being checked offers no second one, here as before, and says « Ne paie pas une deuxième fois. » on the plan's page too, once they left it.
- **T4.** Short days on the cards and the page, in full by ear; at checkout, before anything is paid, « Dernier retrait le 5 janvier 2027 à 18 h. » and until when to leave.
- **T48.** « Payer mon acompte » has no amount, as the mockup draws it: the sum is alone and large on the page. With fees, a deposit isn't all that's taken, so the button says « Payer 3 100 F CFA ».
- **T49, T51.** Every short date and price is said in full by ear; the bar and the movement say nothing by themselves; a phone that asks for less movement has none.

## Read differently from the mockups

- **Consent, the way to pay and the last moment to leave** aren't drawn on « Confirmer ma participation »; the rules ask for them (T33, T43), so they're under what is drawn.
- **« Nous te préviendrons »** is left out: nothing tells a buyer that a refund has arrived until the notifications of Stage 5. The page is read again by itself while it's open.
- **« Remboursé si le plan échoue »** is written « ton acompte te revient »: « remboursé » is kept for money the partner confirmed (T34).
- **« Simulation interactive »** isn't built: it moved the prototype, and nobody may move a real plan's count.
- **« Paiement en vérification », a full plan, a suspended one, the fees** aren't drawn: they take the same parts.
- **« Meilleur prix »** is written on the last step, as the founder's text has it and the mockup doesn't (T49). « Minimum requis », on the first one in the same text, isn't: « Encore 3 acheteurs pour débloquer le plan. » says it.
- **The brand's own wordmark** is on Accueil, not the mockup's drawing of it (brand p2). The tab keeps « Bons plans »: « Les bons plans » doesn't fit a quarter of a 320-point phone.
- **« Les boutiques cherchent pour toi. »** leaves Accueil with the green card that said it: the mockup has the search alone.
- **« Comparer »** stays beside « Le Prix du Jour », which the mockup draws without a way to the others.
- **Four pictograms** (share, calendar, box, shield) are the mockups' own, in the outline the app's icons have.

## Two asks after the first pictures

The founder, on 29 December 2026 at 04:37 and 04:39 UTC, once they had seen the plans' pages: « i want people to the 15000 F as the original starting price », then « make sure to make less confusing ».

- **The starting price** is what one costs at this shop without the plan (`starting_xof`, ADR-087, the api lane's branch `api/st6-starting-price`). It's shown above the price, its amount alone crossed out, on the cards and the plan's page while the price can move; not at checkout, beside « Prix final » or on a plan that failed. The app reads it as an optional field (`src/api/plans.ts` `start`, `src/api/shapes.ts` `isCampaignCard`): a server that doesn't say it changes nothing, and one that isn't above the maximum is refused. The conditions say what it is, first: « Le prix de départ ».
- **Each amount has one plain meaning** (`priceOf` in `src/plans/planWords.ts`): the starting price, the price with the buyers it takes, how low it can still go, and the most it can be once it's below it. The words for what came before are in ADR-086.
- **The shop's form** (M13) says « Les prix du plan », why the price falls, and « Tout le prix » for a plan paid in full; the shop's own plan (M14) loses its yellow ground and says « Prix provisoire ». Its field « Prix de départ · facultatif » is under the prices (`starting_xof`, on `main` since the api lane's PR #552): above the first price, at most twice it (FQ154), each refusal under the field with the price it's judged by, as soon as the first price is typed. Left empty, nothing is said of it. « Voici ce que l'acheteur verra » has it crossed out, the shop's own plan has it crossed out too, over « Maximum », and « Refaire un plan » takes it up. The shop's own words (slice 12) never fill it: when they say « prix de départ », the prices heard are left to the shop, since one of them may be this one, which nobody pays. A draft kept before the field is read as having none.
- **With fees**, « frais à part » follows « Maximum : … », or « Peut encore baisser à … » on a page without it. On a plan published before ADR-085, whose maximum is above the price of its fewest buyers, the page has both.

## Simpler still

The founder, the same day, on the redesigned pages: « and also remove the ' tu ne paieras jamais plus cher' and just keep the ' peut toujours baisser a .....' or something better ». Branch `app/st6-plans-words`; the public page says the same in the web lane's.

- The sentence is gone everywhere: the plan's page, the cards, and the conditions, whose « Le maximum » answers « 14 000 F CFA pour ce produit. »
- « Peut encore baisser à 12 500 F » says what the founder's « toujours » means, and can't be read as « it can always go lower ». It's said while it's true (`mayFall` in `src/plans/planWords.ts`, and only while the lowest price is under the one shown): not at the lowest price, nor in a suspended plan, nor while the last payments are checked. In a full plan it stays: who holds a place may still pay.
- « Maximum : 14 000 F » comes under it only once the price is below it. The price can go back up when somebody leaves, and a page that only said how low it can go would hide it (T28). At 14 000 F the amount is the maximum: it isn't written twice. When that price can't go lower either (a suspended plan, one of a single price, or while the last payments are checked), « maximum » stands beside it in place of « prix provisoire », so no provisional price is ever alone (T28).
- The shop's form says the same to the shop: « 14 000 F CFA dès 3 acheteurs. Peut encore baisser à 12 500 F CFA. »

## What isn't here

The design rules the founder wants for the whole of Mon Bro: they're proposed for the other pages once these are seen. The public page (W01) follows in the web lane's branch, with the same words.

## New words

« À partir du minimum », « Les prix du plan », « Plus il y a d'acheteurs, moins chacun paie. », « Tout le prix » (M13) · « Prix de départ · facultatif », « Votre prix pour un article seul, sans le plan. Les acheteurs le verront barré : dans ce plan, personne ne le paie. », « Il doit être plus haut que …, votre premier prix. », « … au plus : le double de votre premier prix. » (M13) · « Prix de départ · … » (M14) · « Le prix de départ » (the conditions) · « Bonjour Ben, » · « Gounghin + 2 zones » · « Qu'est-ce que tu cherches ? » · « Confirmé aujourd'hui à 08:40 » · « Voir le plan » · « Prix de départ : … » · « dès … acheteurs » · « Peut encore baisser à … » · « Maximum : … » · « … , frais à part » · « … pour ce produit. » (the conditions) · « prix provisoire » · « Prix provisoire » · « … sur … acheteurs confirmés » · « Encore … acheteurs pour débloquer le plan. » · « Encore … acheteurs pour passer à … . » · « Le meilleur prix est atteint. » · « Minimum atteint » · « Plus on est nombreux, moins on paie » · « Prix actuel » · « Meilleur prix » · « Fin le … » · « Acompte : … » · « À payer : … » · « Moins de … acheteurs à la fin : ton acompte te revient. » · « Je participe » · « Participer de nouveau » · « Ma participation » · « Acompte payé » · « Participation annulée » · « Montant à rembourser » · « Montant remboursé » · « Remboursement » : « À venir », « En cours », « À vérifier », « Confirmé » · « Ton argent va te revenir. » · « Ton remboursement est en cours. » · « Mon Bro vérifie ton remboursement. » · « Ton argent est revenu sur ton moyen de paiement. » · « Suivre mon remboursement » · « Prix maximum » · « Dernier retrait le … . » · « Ce plan ne prend pas de nouveaux acheteurs pour le moment » · « Pour participer, tu paies … » · « … ou si la boutique ou Mon Bro l'annule » · « Confirmer ma participation » · « Reste à payer au maximum » · « Le reste dépend du prix final. » · « Ton acompte est déduit du prix final, ou te revient si le plan n'atteint pas … acheteurs. » · « Payer mon acompte » · « Il te reste … à payer au maximum. » · « Du … au … . »

## Review

Two fresh reviews of the first push (`1b03ee411`), on 29 December 2026: one of the whole, one of the money and privacy alone. Both found the most serious point. Corrected, each with its test:

1. Who came back to a plan and left it again saw neither the cancellation nor their refund: the plan's page is now opened over one given place, never over the next.
2. A payment the partner says again it's checking was said as settled on the page of a place that's gone.
3. « Prix max. si le plan réussit » said of a maximum above the first step.
4. A lower price promised once the last payments alone are checked, or in a suspended plan; « Plus on est nombreux, moins on paie » over a single price; « Il peut remonter » at its highest price.
5. Two filled buttons while « Annuler ma participation ? » was asked.
6. The deposit nowhere on a full, suspended or unopened plan: it's with the page's dates then.
7. The last hour to collect, and the sum with fees on « Payer », missing at checkout.
8. The box still ticked past the last instant to leave (older than this branch).
9. A lowest price shown unchecked; a card that loaded the largest photo; a card that ended a day late at midnight; each card two stops for a screen reader; the plan's news said on the cancelled page; a price that blinked before it came in; « Plan d'offre » over a confirmed place offline; an empty bar at the foot.

The first pictures (`1b03ee411`), read beside the mockups at 390 and 320 points and at 200 % text, gave three more: two rules one under the other between what is paid and the dates, « Voir mon paiement » without the mark of a way to a page, and a strip of another white under a page with no button at its foot.

Accueil had a fresh review of its own. Nine points, no price or time wrong. Corrected: a card's photo is no longer read a second time, here and on the plans' and the prices' cards; « Confirmé … » sits right under the price it's the hour of, since the other shops may have confirmed at another; the keyboard stays down for who chose to speak, then stopped; the photo's kind is under a small photo, where it hid the product; the search's words can't lose their last one; tests that say when the keyboard comes and when it doesn't; comments that told the old Accueil. Left: at 320 points the zones go under the wordmark, whole; and the prices of two cards sit a line apart when one's count of shops is no longer known.

The shop's form and the photos of `main` had a fresh review too (`a5e63cd8f`, `4f99fbc24`). Nothing sent wrong; eight points, corrected: a price said out loud never takes the place of one typed that it doesn't name; an older plan made again keeps two rows of prices; « Il en faut plus que … » names the minimum on the second row; the tests' own server refuses a second price at or under the minimum, as the real one will (ADR-085); the phone's kept copies from before are dropped, since their photos have no address for a card; and several photos no longer push the price down.

The starting price and the simpler words had a fresh review too (`2887586af`), and the web lane's reader found its first point as well. Eight points, corrected, each with its test: « Tu ne paieras jamais plus. » could be heard as « never again », so it's « … jamais plus cher. »; an older plan paid in full said its maximum « dès 3 acheteurs » on a card and in the conditions; the phone's copy of a plan without a starting price is read again (`BUSTER` "16"); « Dans ce plan, personne ne le paie. » in the conditions; the shop's own plan called a price « provisoire » before enough had paid; its summary spoke of a range no buyer reads; the conditions didn't say « frais à part »; three stale comments. Its fourth point, another name for « Prix de départ », is the founder's to decide: they chose « original starting price », and it's what the page says.

The shop's field had a fresh review of its own. Nothing wrong in what is published or sent again; five points, corrected, each with its test: a « prix de départ » in the shop's own words could become a price buyers pay (the api lane is asked to read it apart as well); any refusal of a draft said the product was no longer sold, when only a refusal of the product says so; the hint said nobody pays that price, which is true in the plan alone; two tests that proved less than they said; the amount wasn't crossed out on the shop's own plan.

The words of « Simpler still » had a fresh review too (`6e5f08c5d`). No price or sentence false in any state; corrected, each with its test: a price at its highest that can't fall any more (a suspended plan, one of a single price, the last payments being checked) stood as « prix provisoire » with nothing that said it's the maximum, so « maximum » is beside it now; ADR-086 and two comments said that a full plan doesn't promise a lower price, though who holds a place may still pay; no test read the new lines as they're drawn, nor a lowered price in a suspended plan. Answered: a card whose price has come down has four amounts, its maximum the last, since a page that only said how low it can go would show one side of it.

Answered: the payment page's « Voir le plan » still adds a page under Back, as before. The rulebook's T4, T28 and T48 and FQ7 keep their old words until their own PR, after this one is approved (ADR-086).
