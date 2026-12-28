# Stage 6, app lane: two follow-ups

Branch `app/st6-follow-ups`. Screens M11 (the history of a stock line) and B23 (« Ma réservation »). Both come from what the Plans d'offre bring: a plan that succeeds records one movement of stock for each of its buyers, which pushes a line's other movements past the fifty the page read, and more buyers wait at a counter with their code on screen.

## A shop's stock history

- **Its older movements** (spec §9, T22). The page showed the last fifty and said nothing of the others. « Voir les mouvements plus anciens », at the end of the list, reads fifty more at each press, until there are none.
- **None missed, none twice:** a movement never changes once recorded. A new one goes in front of those already read, which stay where they are, on the page and under a screen reader. If more than fifty came between two reads, the history starts again from the last ones, rather than leave a gap.
- **On the phone,** the last fifty stay for reading offline (T52), as before; the older ones only while the page is open.
- **To a screen reader:** it goes on at the first of the older movements once they're read; older ones that can't be read are said, with « Réessayer ».

## « Ma réservation » at the counter

- **It finds out by itself.** While a reservation is to collect and its page is in front, it's read again every 30 seconds, as a plan's page is. Handed over, the page turns to « Ton achat a été remis » and its code leaves the screen and the memory (T13); held by a case or ended, the page says why, and what comes back of a plan's money, read again with it (T41). Each is said once by ear, whole. Back in front after another page, it's read at once.
- **What doesn't change:** a read that fails leaves the code on the screen (FQ50); under another page or once ended, nothing is asked (T53). The server alone says what the reservation is; a code shown opens nothing that it doesn't check again at the counter (T25).

## Two words the server will say later

The api lane's next slices add one word to each of two closed lists. The app has to know them first, so they're here before the contract has them:

- **Why money comes back** gains `plan_cancelled`: Mon Bro cancelled the plan (S06), as `seller_cancelled` is the shop. A buyer reads « Mon Bro a annulé ce Plan d’offre. » on their payment. The shop's own becomes « La boutique a annulé ce Plan d’offre. »: « Annulé par la boutique », under « Remboursement à venir », read as if the refund were what was cancelled.
- **What a shop's case is about** gains `not_collected`: a plan's buyer didn't come by the last day of collection (FQ135). The server opens it; the case's page says « Un produit n’a pas été retiré à temps » to whoever manages the branch, as for a sale's other cases. It says no more than the server knows (nobody recorded a handover by the last day), and stays true if the product is handed over after it. « Assistance » names the product and its sale, as today, so two cases about one sale differ there by their status alone.

A word the app doesn't know still reads as before: a refund being checked, « Votre dossier avec Mon Bro ». A reason the contract adds without its words here still stops the app's types; one missing from the app's own list now fails a test.

## New words

For shops: « Voir les mouvements plus anciens », « Les mouvements plus anciens n’ont pas pu être lus. », « Un produit n’a pas été retiré à temps ». For buyers: « Mon Bro a annulé ce Plan d’offre. », and « La boutique a annulé ce Plan d’offre. » in place of « Annulé par la boutique ».

## Checks

`tests/stock-history.test.tsx` (eight tests), four more in `tests/pickup.test.tsx` and one in `tests/plan-pickup.test.tsx`; for the two words, checks in `tests/payment-words.test.ts`, `tests/case-words.test.ts` and `tests/api-shapes.test.ts`. In both files of the pickup's tests, and in `tests/reserve.test.tsx` for a reservation at its deadline, the fake server's clock now goes on with the phone's (`serverClockRuns`): it stood still, and a page read again as time passes was told that none had.

Lab: `M11-historique-plan` has the way to older movements. No new state.

## Review

A fresh subagent read this on 27 December 2026 and named twelve points. Corrected, each with a test: a count or a discrepancy recorded lost the way to the older movements; a new movement took away the older pages already read; a plan's reservation that ended by itself didn't say what comes back of its money; the page didn't read again on coming back in front; a connection lost while older movements were read moved a screen reader; an ending found by itself was half said, or not at all; the phone's copies kept before are dropped (`BUSTER` 14); three tests of the deadline had come to pass by the read again rather than by the page's own countdown, and check the countdown again; the fake server's cursor is a movement, as the server's.

A second one read the two words added since. Corrected: a reason under a refund's title read as if the refund were cancelled; the case's title blamed a buyer for what the server can't know; a reason missing from the app's own list went unseen; the refund's page wasn't tested in each state with it.

Taken out: one line for all of a plan's buyers. Each is recorded in a transaction of its own, so nothing on a movement says that two belong to the same plan; to group them by their time would be a guess. It can come back once a movement names its plan.
