# Stage 6, app lane, slice 6: what a plan came to, and its pickup

Branch `app/st6-outcome`. Screens B21 (handoff 8's F08 to F10), B23 (F11) and a pickup missed (F15, FQ135). The plan it follows is `stage-6-app.md` (slice 6, approved on 26 December 2026). It needs `app/st6-participation` on `main`. The receipt of what a plan sold (B24, B27) is slice 10's.

## What a buyer sees

The plan's own page, once it's decided, for a buyer who had a place in it:

1. **It succeeded**: « Prix final », how many buyers made it; « Acompte déjà payé » or « Déjà payé »; what comes back, when something does; « À payer au retrait », 0 F CFA included; the shop, when to collect, and « Prix fixé le 4 décembre à 18:06. ». « Voir mon retrait » in the bar at the foot opens « Ma réservation ». For a moment after the decision it's held: « Le détail de ton retrait arrive dans un instant. » Once collected: « Produit retiré. », with no date to come for.
2. **Too few buyers**: « Minimum non atteint », « 7 acheteurs sur les 10 nécessaires. », what comes back, and « Suivre le remboursement ».
3. **Cancelled**: the same, under « Ce Plan d'offre a été annulé ».

Someone without a place reads slice 2's page. So does someone whose place ended before the decision: their own reason, and now what comes back with it. A payment found taken after the place had ended (not confirmed in time, or said to have failed) says that it isn't confirmed and what comes back, never that it failed.

**Its pickup** is « Ma réservation », the page every reservation has (B22, B23), with what a plan adds:

- « À payer au retrait », then « Prix final » and « Acompte déjà payé ». With all of it paid it says 0 F CFA beside the final price, and no more; the box is « J’ai vérifié le produit. », and nothing asks for money at the counter.
- No « Annuler ma réservation »: its price is set and it's paid for. « Obtenir de l’aide » in place of « Signaler un problème », about its payment, where the money is. Beside a case about something else (a refund, say), the shop can still be reported (FQ130); with nothing left to report, the case that stands opens. Before the report is sent, the form says that the handover stops; once it's sent, this page is read again and hides its code.
- **The shop suspended since**: « Tu peux quand même retirer ton achat. En cas de souci, touche « Obtenir de l’aide ». », the name this page has, and no date.
- **Its last day passed**: « Le délai de retrait est passé » and « Rien n’est décidé sur ton argent : Mon Bro s’en occupe avec toi et la boutique. » The code stays: the shop can still hand it over. Mes réservations keeps it under « À retirer »; Accueil no longer calls it the day's pickup. If it passes while the page is open, it's said by ear, once. Read a while ago, the page says that the day has passed and nothing of the money: something may have been decided since.
- **Ended without a handover**: why, what comes back once its payment is read, and « Voir mon paiement ». Decided by Mon Bro, « Suivre mon dossier », found by its payment: the payment itself no longer names a case once it's decided.

## How it holds

- **Every sum is the server's** (T38, T39): what was paid, what comes back, what is left to pay.
- **A refund has its own state's words** (T34, T41): « à venir », « en cours », « à vérifier », « confirmé », the last on the partner's word alone.
- **A payment the partner hasn't settled** is said as such, whatever was decided, and nothing is to be paid again (T35).
- **The money is always accounted for.** With no refund, « Annulé par ton opérateur » when the partner took the payment back itself (T41), and « Voir mon paiement » as long as it has something more to say. « Suivre le remboursement » is written only where the refund and its sum are said. With fees, that they don't come back.
- **What is left to pay is read, never worked out**, and only for a plan that succeeded with them in it (T39).
- **An old copy says it's old** (T52): when it was read, and it's asked again until the server answers.
- **Nothing says that a deposit is lost** (T43).
- **What isn't there yet comes by itself**: the pickup a moment after the decision, and a refund that moves, by a read every 30 seconds while the page is in front. Each is said by ear too, once. Then nothing is asked any more.
- **No deadline ends a plan's reservation** (T43): only the server's word does. The hour that passes while the page is open is said, and takes nothing away (T1).
- **The two parts of its price** are the server's, and an answer whose parts don't make its price is refused whole (T39).
- **« Simulation — aucun argent réel »** (T44): the purchase a plan made says it itself (`simulated`, in the contract since the api lane's #470), so its page says it at once, whether its payment can be read or not, and from the phone's copy too. « À retirer » in Mes réservations and « Ton retrait du jour » on Accueil say it once over their cards when all are, else in each that is, never over real money. Accueil says it once for its payment, its pickups and its plans. An answer without it is taken as simulated, as every payment is until a partner is contracted. « Mon reçu » says it from slice 10 on.
- **The reservation and its payment are read together**, each time: what ended the one is what the other's money comes back for. A refund read earlier says nothing once its payment can't be read again (T41).
- **One wrong sum never hides the rest**: the page refuses it, and Mes réservations, whose cards show none of a plan's sums, keeps every line.
- **In Mes réservations' copy on the phone**, only that a plan made it, whether its last day has passed and whether its money is simulated (T14).
- **The phone's copy** keeps the way to the pickup, for a counter without a connection, and no sum nor payment (T14).

## New words

« Suivre le remboursement » and « Voir mon retrait » are the frames'. New: « Le détail de ton retrait arrive dans un instant. », « Produit retiré. », « J’ai vérifié le produit. », « Présente ce code au moment de recevoir ton achat. », « Rien n’est décidé sur ton argent : Mon Bro s’en occupe avec toi et la boutique. » (FQ135's), « Tu peux quand même retirer ton achat. En cas de souci, touche « Obtenir de l’aide ». », « Ton opérateur a annulé ton paiement. » and « Cette réservation est terminée. »

## Tests

- `tests/outcome.test.tsx`: the words of each result and each refund state, 0 at the counter, one buyer, a payment not settled, a place that ended before; the page, its two ways on, what comes by itself, what is said by ear, the phone's copy.

- `tests/plan-pickup.test.tsx`: what's left and its two parts, 0 at the counter, no way to cancel; the last day passed, also while the page is open; its help, with and without a case, about the shop or something else, and what a report stops; the shop suspended; its payment that can't be read, or no longer; ended while the page is open; each way it ends and each refund state; collected; what the phone keeps. `tests/api-shapes.test.ts`: the contract's examples taken, and sums that don't hold refused.

## In the Lab

`B21-prix-final-acompte`, `B21-prix-final-remboursement-en-cours`, `B21-prix-final-remboursement-confirme`, `B21-retrait-bientot`, `B21-produit-retire`, `B21-minimum-non-atteint`, `B21-annule-par-la-boutique`; `B23-retrait-d-un-plan`, `B23-rien-a-payer`, each with its foot, `B23-plan-delai-passe`, `B23-plan-non-fourni`, `B22-mes-reservations-plans`.

## Review

A fresh subagent looked at its money, privacy and wording on 27 December 2026: two points to fix (a result with no refund said nothing of the money; a refund owed after three other endings wasn't said), two that should be (« Suivre le remboursement » beside a place still held; an old copy that didn't say so) and five small ones. All nine are corrected, each with its test, and so are the thirteen planted mistakes the first tests had missed.

Its pickup was read on 27 December 2026 by two other fresh subagents, one for the whole page, one for privacy and money alone: no leak, and no way to another reservation's code or to one that's held or over. Between them, five points to fix: the page behind kept its code after the buyer reported the shop; help led to a case about something else; a suspended shop's words named a button that isn't there; the sums could show without « Simulation »; and an old copy spoke of the money as of now. Seven that should be, and the small ones. All are corrected, each with its test, and thirty-nine planted mistakes are noticed.

One thing they raised is left as FQ135 words it: past the last day, the page shows « À retirer » and the code, and doesn't say in a sentence that the product can still be collected.

« Simulation » read from the purchase itself was reviewed again on 27 December 2026, with the counter's (`stage-6-app-counter.md`). Corrected here: the page opened from the phone's copy said its sum without it; over a list that also held an ordinary reservation, it stood over real money; Accueil could say it twice; and one line without `simulated` would have emptied the whole list.
