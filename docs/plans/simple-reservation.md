# Simplification, part 5 · The reservation, its code and the receipt

`app/st2-simple-reservation`, the app lane. ADR-067.

The fifth of the seven parts the founder chose, in that order, on 23 December 2026 ("very simple and easily understandable"). As they read it on the card: "One page: the amount, the shop, the deadline, then the code. The buyer still checks the goods before the code appears. The receipt stays short, and « Donner mon avis » opens on its own page."

Nothing new is drawn, and no command, permission or read changes.

## « Ma réservation » is one page (B22 / Ma réservation and B23)

Before: « Ma réservation » showed the product, the amount, the shop and the deadline; « Voir mon retrait » opened « Mon retrait », which showed them again with the code, and led back to « Ma réservation ». The same reservation had two pages, each with its own words for the same states.

Now « Voir ma réservation », from « Mes réservations », Accueil or the review, opens the one page:

1. « À retirer » and the product, with its condition and quantity;
2. « À payer au retrait » and the amount;
3. the shop: its name and zone, address, landmark and hours, « Voir la boutique »;
4. « À retirer avant le 3 décembre à 14 h »;
5. « Ton code de retrait »: « À la boutique, vérifie ton achat, puis coche la case. »; the buyer ticks « J’ai vérifié le produit et le montant de 125 000 F CFA. », then « Afficher mon code »; once it shows, the six digits, what to do at the counter, and « Obtenir un nouveau code »;
6. the reference, for the counter and support, « Voir la conversation », « Signaler un problème » and « Annuler ma réservation ».

- **Each thing once.** The deadline isn't repeated under the code (the code stops at the reservation's deadline: spec §14). « Produit et montant vérifiés » goes: the code shows because the check is done.
- **One that can't be collected** says what happened, first, in one message: expired, cancelled, collected with when, held by a case, resolved by one. No empty code card, no held button, no badge that repeats the title. What follows is the one thing to do: « Voir mon reçu », « Suivre mon dossier » or « Reprendre ma recherche ».
- **Two ways to support become one.** A suspended shop's reservation had « Ouvrir un dossier d’assistance » beside « Signaler un problème »; both opened the same form about the same reservation. « Signaler un problème » stays.
- **Offline**, or when it can't be read: the reservation as last read, with when, and « Code de retrait masqué » with why. « Réessayer » is in the panel at the top, whatever the reservation's state.
- **Left out:** when the reservation was made (« créée le … »), and, for a suspended shop, that it takes no new offer (that isn't about this reservation).
- **One question at a time.** While the cancellation or a new code is asked, the page's other ways wait. A question goes by itself once its answer no longer matters (handed over, expired, held).
- **A cancellation whose answer was lost** has the reservation read again at once, since its code may be on the same page: cancelled, the code goes.
- **The route** `/retrait/[id]` goes. Nothing outside the app named it: no link, no push, no public page.

## The review before reserving (B22 / À retirer)

- The page's title is « Vérifier ma réservation »; the heading under it that said it again goes, and so does « Quantité » as a row (it is beside the condition).
- **Out of stock:** what happened, the product, « Ta réservation n’a pas été créée. » and « Voir les autres offres ». The rows, the badge and the held « Réserver » go.

## « Mon reçu » and « Mon avis » (B24)

- **The receipt** is the product, what was paid at the counter and what remains, then the warranty, the shop, when it was handed over and the receipt's number. A line at zero isn't shown (« Payé en ligne · 0 F CFA », « Frais · 0 F CFA »); « Reste à payer » always is. What the buyer paid online, and each fee, show as soon as there is any.
- **The product's exact description** is under its title, once, with what the title leaves out (T64), in place of three rows (Produit, Variante, Quantité).
- **« Donner mon avis »** opens « Mon avis », its own page: the five scores, the comment, what will be public, « Publier mon avis ». Each score is said beside its name (« 4 sur 5 »); « Choisir de 1 à 5 », five times, goes, since the page says it once at its top. Once given, the receipt has « Voir mon avis ». The page names the product and its shop. Going back to the receipt and in again keeps the scores and the words, in memory only.
- A purchase that can't be reviewed has its receipt alone (FQ87).

## What doesn't change

- **T13, FQ50:** the code is read only once the check is ticked and « Afficher mon code » chosen; held in memory while the page is open; gone when the page closes, when the check is unticked, at the deadline, and as soon as the reservation reads otherwise. Never on the phone's storage, in a log or in a label but its own. The rules moved whole into one hook, `src/requests/usePickupCode.ts`, which keeps less than before: the digits alone.
- **T1:** the state as of now by the server's clock.
- **T7:** another buyer's reservation or purchase reads as one that doesn't exist.
- **T14:** the reservation, the purchase and the review in memory only; the list's own fields on the phone.
- **T22, T24, T27, T54:** reserving, cancelling, a new code and a review: the same commands, keys and versions.
- **T34:** amounts are the server's; nothing is called paid online unless the receipt says so.

## Screens

« Ma réservation »: `B22-ma-reservation`, `B22-annuler`, `B22-reservation-expiree`, `B22-annulee`, `B22-boutique-suspendue`, `-bas`, `B22-introuvable`, `B23-pret-a-retirer`, `-bas`, `B23-avant-verification`, `B23-deja-remis`, `B23-conteste`, `B23-hors-connexion`, `B23-nouveau-code`, `B23-nouveau-code-non-confirme`. The review: `B22-a-retirer`, `-bas`, `B22-prix-modifie`, `-bas`, `B22-rupture-de-stock`, `B22-non-confirmee`. « Mes réservations »: its three states and Accueil's `B04-retrait-du-jour`. The receipt: `B24-paye-en-boutique`, `B24-recu-avec-avis` (new), `B24-paye-avec-frais`, `B24-frais-libelle-long`, `B24-sans-avis`, the four stops; « Mon avis »: `B24-mon-avis`, `-bas` (new), `B24-avis-a-publier`, `B24-avis-refuse`, `B24-avis-non-confirme`, `B24-avis-deja-donne`, `B24-avis-masque`, `B24-avis-reponse`.

Gone, each now another state's page: `B22-ma-reservation-bas`, `B23-expire` (as `B22-reservation-expiree`), `B23-annulee` (as `B22-annulee`), `B23-introuvable` (as `B22-introuvable`), `B24-paye-en-boutique-bas`, `B24-avis-deja-donne-bas`.

New words:

- « Mon avis », « Donner mon avis », « Voir mon avis »;
- over the check: « À la boutique, vérifie ton achat, puis coche la case. », where it was « Vérifie le produit et son prix avant de présenter ton code. »;
- a suspended shop: « Tu peux quand même retirer ton achat avant la date indiquée. En cas de souci, touche « Signaler un problème ». »;
- held by a case: « Le retrait est suspendu pendant l’examen du dossier. » and, on the receipt, « Remis le », since « remise » alone reads as a discount.

What the founder gives up, to say on the card: the receipt no longer lists what is at zero, so « Payé en ligne » appears only with an online payment.

## Readings of the founder's words

- The product comes before the amount: the page is about it, and the buyer checks it.
- « À retirer » stays above it: right after « Réserver », it is what says the reservation is made.

## Tests

`tests/pickup-words.test.ts` (the page by state: what it shows, what it leaves out), `tests/reservation-words.test.ts` and `tests/receipt-words.test.ts` (the lines, nothing at zero), `tests/pickup.test.tsx` (the code's rules, unchanged), `tests/reserve.test.tsx`, `tests/my-reservations.test.tsx`, `tests/receipt.test.tsx` (the review on its own page and back), `tests/support.test.tsx`, `tests/shop.test.tsx`, `tests/screens.test.tsx`.

## Review

A fresh reviewer read the change with the rules above, comparing the two old pages with the one line by line, and ran the states apart. The code's rules moved unchanged. Two things that must be fixed, five that should, and small ones; all are fixed or answered here.

1. **A page shown from the phone's copy had no « Réessayer »** unless the reservation was to collect. It is in the panel now, for every state.
2. **A cancellation made whose answer was lost left the code on screen.** The reservation is read again at once.
3. A question left open outlived the state that allowed it: Android's Back closed an invisible one first. It closes by itself.
4. « Mon avis » lost its scores and words on Back. They are kept in memory, as a support case's draft, with the try whose answer isn't known and its key.
5. « 4 sur 5 » sat in a box as wide as its words, which can lose its last word on Android: the usual hair space ends it.
6. The suspended shop's notice named the assistance, which the page no longer names: it names « Signaler un problème ».
7. Tests hold what only one page makes possible: cancelling with the code on screen, one question at a time, Back with each question, each question past the deadline.

Kept as it is: at 320 points and 200 % text, the six digits take two lines, as before this change.
