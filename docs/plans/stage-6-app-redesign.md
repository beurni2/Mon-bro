# Stage 6, app lane: the Plans d'offre, redesigned

Branch `app/st6-plans-redesign`. The founder, 29 December 2026: « I want bon plans to be redesigned »: today's pages look « more like a technical database interface than a modern shopping application », repeat prices, and one says that the buyer's participation is cancelled « while still displaying Je participe as its primary action ». Two mockups came with it, kept in `design/reference/screens/founder-plans-d-offre/`; their products, amounts and photos are illustrative. ADR-086 says what is decided and what gives way.

## What a buyer sees

- **The cards** (Accueil B04, « Les bons plans » B15, a shop's page B31): the photo, the product, the shop and its zone, one price (« 14 000 F · max. si le plan réussit »), « Peut baisser à 12 500 F », « 0 sur 10 acheteurs confirmés » with a bar, « Fin le 1er janv. », « Voir le plan ». Nothing about deposits, refunds or steps.
- **The plan's page** (B16): « Partager » in the bar at the top; the photo; one large price on a pale green ground; how many have paid, with « Encore 3 acheteurs pour débloquer le plan. »; « Plus on est nombreux, moins on paie » with the steps from the plan's minimum down to « Meilleur prix »; its end and the collection; what comes back; the conditions on their own page. « Acompte : 2 500 F » and « Je participe » at the foot.
- **Once enough have paid**: « Minimum atteint », « Prix collectif provisoire », « Prix actuel » on the step reached, « Encore 2 acheteurs pour atteindre 13 000 F. ». The page is read again every half minute, as before: the bar then fills and the price comes in softly.
- **« Confirmer ma participation »** (B17): what is paid now, alone and large; the highest price and the most that's left to pay; what becomes of the deposit; when and where to collect. Then the way to pay, until when to leave, and the box.
- **« Ma participation »** (B20): that they take part, what they paid, the most that's left, and « Partager pour payer moins ». « Annuler ma participation » stays quiet, last.
- **A participation that's cancelled** has a page of its own: « Participation annulée », « Ton remboursement est en cours. », the amount, the refund's state, « Suivre mon remboursement », and the product as the way to the plan. There, coming back is « Participer de nouveau »: a new review, new amounts, a new box, a new payment.
- **A plan's end** (B21) is built from the same parts.

## The highest price

« 1 à 2 acheteurs · 15 000 F » contradicts a minimum of three buyers: nobody can ever pay it. The server takes it out (the api lane's ADR-085): a plan's highest price is the one at its minimum, and its steps start there. This branch merges after it. The app draws its steps from the minimum whatever the server sends, and never says a price the server didn't.

## How it holds

- **T28, amended by ADR-086.** The provisional price is always with its maximum: « 14 000 F au maximum » under it, or « C'est le maximum » while they're the same, so no figure is written twice. What is paid now is on the page and at checkout, no longer on the cards.
- **T30, T36, T37.** The count is confirmed payments. No step is called the price now before enough have paid. « Prix final » is said of a plan that succeeded alone.
- **T33.** The box names the maximum, starts empty, and is emptied when an amount or a term the page shows has changed. The price now isn't on that page any more, so somebody else's payment no longer empties it.
- **T34, T41.** « Montant remboursé » and « Confirmé » are said on the partner's word alone. Before it, the words are « Ton remboursement va partir » or « est en cours ».
- **T35.** A payment still being checked offers no second one, here as before.
- **T49, T51.** Every short date and price is said in full by ear; the bar and the movement say nothing by themselves; a phone that asks for less movement has none.

## Read differently from the mockups

- **Consent, the way to pay and the last moment to leave** aren't drawn on « Confirmer ma participation »; the rules ask for them (T33, T43), so they're under what is drawn.
- **« Nous te préviendrons »** is left out: nothing tells a buyer that a refund has arrived until the notifications of Stage 5. The page is read again by itself while it's open.
- **« Remboursé si le plan échoue »** is written « ton acompte te revient »: « remboursé » is kept for money the partner confirmed (T34).
- **« Simulation interactive »** isn't built: it moved the prototype, and nobody may move a real plan's count.
- **« Paiement en vérification », a full plan, a suspended one, the fees** aren't drawn: they take the same parts.
- **Four pictograms** (share, calendar, box, shield) are the mockups' own, in the outline the app's icons have.

## What isn't here

Accueil's top (« Bonjour Ben, », the search field, the zones) and « Le Prix du Jour »'s photo cards, which the first mockup draws too, and the design rules the founder wants for the whole of Mon Bro: they're proposed to the founder once these pages are seen. The public page (W01) follows in the web lane's branch, with the same words. A shop's own form still asks « à partir de 1 acheteur »: its first price becomes the one from the plan's minimum in a small branch after this one.

## New words

« Voir le plan » · « Prix max. si le plan réussit » · « max. si le plan réussit » · « Peut baisser à … » · « … au maximum » · « C'est le maximum » · « prix provisoire » · « … sur … acheteurs confirmés » · « Encore … acheteurs pour débloquer le plan. » · « Encore … acheteurs pour atteindre … . » · « Le meilleur prix est atteint. » · « Minimum atteint » · « Plus on est nombreux, moins on paie » · « Prix actuel » · « Meilleur prix » · « Fin le … » · « Acompte : … » · « À payer : … » · « Moins de … acheteurs à la fin : ton acompte te revient. » · « Je participe » · « Participer de nouveau » · « Ma participation » · « Acompte payé » · « Participation annulée » · « Montant à rembourser » · « Montant remboursé » · « Remboursement » : « À venir », « En cours », « À vérifier », « Confirmé » · « Ton remboursement va partir. » · « Ton remboursement est en cours. » · « Mon Bro vérifie ton remboursement. » · « Ton argent est revenu sur ton moyen de paiement. » · « Suivre mon remboursement » · « Confirmer ma participation » · « Reste à payer au maximum » · « Le reste dépend du prix final. » · « Ton acompte est déduit du prix final, ou te revient si le plan n'atteint pas … acheteurs. » · « Payer mon acompte » · « Il te reste … à payer au maximum. » · « Du … au … . »

## Review

To come: one fresh review of the whole, one of the money pages.
