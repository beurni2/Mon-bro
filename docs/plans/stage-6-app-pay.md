# Stage 6, app lane, slices 3 and 4: joining a Plan d'offre and paying

Branch `app/st6-pay`. Screens B17, B18, B19 and the first part of B20. The plan it follows is `stage-6-app.md` (slices 3 and 4, approved on 26 December 2026). The two are one pull request: the review alone would be a page nobody can reach, and paying can't be tried without it.

## What a buyer sees

1. **On the plan's page**, « Je participe · 3 000 F CFA » in the bar at the foot. The amount is what will be asked now, fees included. It's there for whoever may join: the plan takes someone, and no place of theirs stands or may still be paid for. Without a connection it waits and says so. A guest signs in first and lands on the same plan (T19).
2. **« Vérifier et payer »** (B17, F05): the product; what is paid now; what is left to pay at the counter, at the price now and at most; the shop, and when to collect; how to pay; until when to leave; one box, never ticked for them, that names the maximum. « Payer 3 000 F CFA » is held until then, with one line that says what's missing.
    - Outside their zones: the shop's address, and a second box for this plan alone (T18).
    - All of it paid online: « Rien à payer au retrait », and what a lower price gives back.
    - A figure that changed: what it was stands beside it, and the box is to tick again (T33).
    - One network alone is already chosen. Two aren't.
3. **The partner's page** (B18) opens by itself, once, in the phone's browser sheet. Behind it is the payment's page, which the buyer comes back to: « Paiement en vérification », « Si tu as déjà payé, ne recommence pas. Sinon, ouvre la page de paiement. » and the button that opens it.
4. **The partner's word** (B19): « Acompte confirmé », or « Le paiement a échoué », and « Voir le plan ».
5. **The plan's page once they're in** (B20, F06): « Ton acompte est confirmé. Tu participes ! », what was paid, what is left at the counter, « Voir mon paiement ». While it's being checked: « Paiement en vérification. Ne paie pas une deuxième fois. », and no way to pay again. After a payment that failed for certain: that, and « Je participe » again.

Leaving a plan and sharing it are slices 5 and 11. « Acheteur non éligible » (B17) isn't drawn: the contract refuses nobody for who they are, and a plan that can't be joined says so in one sentence.

## How it holds

- **What was read is what's sent** (T33). The page is made from two reads in this order: the quote, with every amount and the hash of the terms, then the plan, with the product and how few buyers stop it. So its words are never older than the terms it accepts, and terms that move between the two are refused by the server. When a later read of the plan says something else, the two are asked for again at once, and « Payer » waits. « Payer » sends its id, the hash of its terms, the network, the maximum as the box named it and each box. The app works out no amount (T38, T39).
- **The box is good for what it was ticked for**: every figure, the terms, the product, the shop, its address and the dates. It's kept while they stay the same, through a quote asked for again; anything else unticks it, and the one for a shop outside the zones, and they stay so if it comes back. The network a buyer chose is never replaced by another: if it's gone, they choose again. What changed is said over the amounts, beside each of them with « Avant », and by the button.
- **The quote's end is the server's** (T1). It's asked for again at that instant, when the page comes back in front, and when the server says it no longer holds. It holds no place and stays in memory (T14).
- **One press, one payment** (T54, F01). One key goes with what was accepted until the server has judged it. A lost answer locks the page as it was accepted, and the next press sends the same under the same key. If the page was left meanwhile, the plan, the payments, Accueil's card and Moi's line are read again, and say where the place stands. From the press on, even if the app is closed before the answer, nothing read before it is believed: the plan's page offers no place, and no list says there's no payment (T33). Nothing of the answer itself is written on the phone: it may come after someone signed out (T14). The payment's page never opens over another one: it waits until « Vérifier et payer » is in front again.
- **Nothing in the app confirms anything** (T34). Opening the partner's page, closing it or coming back asks the server, and « Tu participes ! » is shown on a place the server calls confirmed with its money. A state this version doesn't know is still being checked: never confirmed, never free to pay again (T35).
- **The partner's address** is read from the payment's own page alone, over https only, for the payment asked for, without anyone's name in it, and while nothing was taken as far as the server knows. « Ouvrir la page de paiement » asks the server first and opens the address it gives then, never the one shown: the payment may have been made meanwhile, or its five minutes ended (T35). It stays out of the phone's copy, of what a screen reader says and of every log (T14).
- **The end of the session closes the partner's page** on an iPhone, where it's a sheet over the app (T13, T21). On Android the page is the browser's own and stays among the phone's open ones; its address ends with the payment.
- **The phone's copy** of a plan keeps where the buyer's place stands and why it ended, each field named, and neither its payment nor its amount (T9, T14): offline, whoever has one isn't told they have none.
- **By itself, once.** Only for a payment just started here. The payment's page then asks the server every two seconds for the address, at most ten times or so; after that it's a payment being checked like any other. It opens nothing over another page, nor for a payment the partner is already checking, whether that was known at the press or by the time its address came (T35). Nor for one started from another phone, which the server says (`resumed`): they may have paid there a moment ago, so « Si tu as déjà payé, ne recommence pas. » comes first and the page is theirs to open. One found again later opens nothing by itself (F03). Back in the app, the server is asked at once, however recent its last answer.
- **After a lost answer,** « Payer » goes again under the same key, and nothing opens by itself. A refusal then says nothing of the first try, so nobody is told that nothing began, unless the terms moved: the server judges those only for a payment that never began (T34, T35). The page stays closed because the buyer may have paid from another phone meanwhile (T35). The partner's page is theirs to open.
- **A payment that failed can be found taken later** (T35). Why the place ended doesn't change, so the page goes by what the partner said last: « Le paiement a échoué » only while that's still so (T34).
- **A place confirmed keeps « Tu participes ! »** while its payment is looked at again: the payment's own page says that.

## One new package

`expo-web-browser` (~58.1.0), Expo's own, for the browser sheet over the app: closing it is back in the app, where opening the phone's browser would leave the buyer in another one. It's in Expo Go (Expo's SDK 58 documentation, read on 27 December 2026), needs no config plugin, and sees nothing but the address. On Android the page stays among the phone's open ones, which is what the package does by itself (read in its 58.1.0 code), so whoever leaves it to read their operator's code finds it again.

## New words

« Je participe · {amount} » is ux §11's. The others the sources don't give:

| Where | Words |
|---|---|
| Plan | « Tu pourras participer quand la connexion reviendra. » |
| B17, what's missing | « Choisis ton moyen de paiement. », « Coche les deux cases pour payer. », « Tu pourras payer quand la connexion reviendra. » |
| B17, changes | « Un montant a changé », « Vérifie-le, puis coche de nouveau la case. », « Tu as accepté les nouveaux montants. », « Les conditions du plan ont changé », « Relis-les, puis coche de nouveau la case. », « Tu as accepté les nouvelles conditions. », « Avant · {amount} » |
| B17, refusals | « Tu ne peux pas participer à ce plan maintenant. », « Le paiement n'a pas commencé. Réessaie. », « Revenir au plan » |
| With fees, B16 and B17 | « Moins de {count} acheteurs à la fin : le plan s’arrête et l’argent du produit revient à chacun. », « Moins de {count} acheteurs à la fin : ce que tu as payé pour le produit te revient. » (spec §13: nothing is promised of the fees) |
| B17, with fees, before the box | « Une fois ta place confirmée, les frais ne reviennent pas. » (spec §13; none in the pilot) |
| B17, all paid online | « Rien à payer au retrait. » |
| B17, leaving is over | « On ne peut plus annuler depuis le {when}. » |
| B18 | « La page de paiement s'ouvre… », « Si tu as déjà payé, ne recommence pas. Sinon, ouvre la page de paiement. », « Ouvrir la page de paiement », « La page de paiement ne s'est pas ouverte. Réessaie. » |
| B19 | « Voir le plan » |
| B20 | « Ton paiement est confirmé. Tu participes ! », « Déjà payé », « Si tu as déjà payé, ne recommence pas. Sinon, ouvre ton paiement. » |

## With it: a plan's units in the stock's history (M11)

A Plan d'offre moves a shop's stock in three ways the history didn't know: units set aside when the plan is published
(`pool`), one reserved for each buyer once it succeeds (`allot`), and what's left given back when it ends (`unpool`),
recorded by the plan itself (`campaign`), never by a buyer. The contract's description names them before its list holds
them, and one unknown word would refuse the whole page, so the app reads them first. The words: « Mis de côté pour un
Plan d’offre », « 30 unités mises de côté »; « Réservé à un acheteur d’un Plan d’offre », « 1 unité réservée »;
« Retour d’un Plan d’offre », « 29 unités libérées »; each « Mon Bro », as for a reservation (FQ48).

## Tests

- `tests/joining.test.tsx`: B17, its amounts, what holds « Payer », the quote's end, a changed figure, a shop outside the zones, fees, refusals, a guest, the phone's copy.
- `tests/paying.test.tsx`: « Payer » and what follows, UX06's path, a lost answer, two presses, two phones, terms that moved, the last seat, too many tries, the partner's page that never comes, that doesn't open, or that's found again later, and the plan's page by where the place stands.
- `tests/api-shapes.test.ts`: every example of the contract passes its guard; sums that don't hold, a place without its money and an address that isn't https are refused.

## In the Lab

B17: twelve states and the two of a press; B18: four; B19: `confirme`, `echoue`; B20: `paiement-en-verification`, `acompte-confirme`, `paiement-integral-confirme`, `paiement-echoue`. The states of B16 that take someone now show the bar at the foot.

## What the partner is asked for (FQ21)

Two things the app can't do for the partner's page, to put to whoever is contracted:
- an address that works for a few minutes and for one payment, since the phone's browser keeps its history;
- a page that shows nobody's number or name from an earlier visit, since the browser's cookies belong to the phone and not to the account.

And one for the api lane's part, once a partner is contracted: the server gives the app only an address on that partner's own domain. The simulated partner needs none of this.

## Only a phone can say

How the sheet opens and closes, on the founder's iPhone in Expo Go, once a plan is on `dev` with the simulated partner (risk R4 of the plan). Until then the emulator's screenshots and these tests are the evidence.

## Review

Three independent reviews on 27 December 2026, each by someone who hadn't seen the work, before the pull request:
- **The whole slice** (01:36 UTC): its findings are corrected in the code above.
- **Money and concurrency** (07:00 UTC): the same, with a test for each.
- **Privacy and security** (10:54 UTC): nothing to correct before merging, and four small points, all corrected: a refusal after a lost answer no longer says that nothing began; the partner's sheet closes with the session on an iPhone; the phone's copy names each field it keeps of a place; and this plan says what the browser keeps. It asked for five tests, all added: the session ending while « Payer » is on its way, and with the partner's page open; the partner's address in no label and no announcement; a copy saved before this version; and the exact fields of the kept place.

Four mistakes planted on purpose in those corrections were each noticed by one test.
