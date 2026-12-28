# Stage 6, app lane, slice 10: the receipt of what a plan sold

Branch `app/st6-receipt`. Screens B24 (« Prépayé » and « Remboursement partiel ») and B27 (« Corrigée ou remboursée »). The plan it follows is `stage-6-app.md` (slice 10, approved on 26 December 2026). It needs `app/st6-outcome` on `main`, and for B27 the two fields the api lane adds to a saving with `api/st6-plans-read` (`refunded_xof`; the app doesn't read `corrected_at`).

## What a buyer sees

**Mon reçu**, once a plan's purchase has been handed over:

- The card says « Prix final » first, then the two parts that make it: « Payé en ligne », and « Payé au comptoir » when there was something left to pay there. The partner's fees, where the buyer paid any, are a line of their own (« Frais »), never in the price (T38). « Reste à payer », 0 F CFA. Everything paid at the shop's counter reads as before.
- What was paid online above the final price isn't on the card: it's no part of the price. It's said under it, as what comes back or came back, in its refund's own words, with why it does, or what it waits for (FQ126).
- « Voir mon paiement » opens the payment. « Obtenir de l’aide pour cet achat » is about that payment, where the money is, as on « Ma réservation ».
- « Simulation — aucun argent réel », while the partner is the simulated one.

**Mes économies**, once money of a purchase came back after it was collected: « 1 000 F CFA remboursés ». A purchase whose money came back, a part as the whole, stays in the list and says no saving any more: after it was collected, money goes back only for a product returned or never received (the api lane's rule; corrected by `app/st6-around`: a part used to leave the saving as it was).

## How it holds

- **Every sum is the server's** (T38, T39). An answer whose two payments don't make its final price is refused whole, and so is a plan's purchase that names no payment, or a purchase at the counter that says money was paid online.
- **A refund has its own state's words** (T34, T41), from its payment, read beside the receipt each time the page opens. Until that read has answered, or if it can't, what comes back isn't said at all: the page says that something couldn't be read, with « Réessayer ».
- **No sum before the page knows whether the money is real** (T44): a plan's receipt shows once its payment has been read, as « Ma réservation » does. The purchase says it too, but the receipt still waits: the partner's fees are the payment's to say (T38).
- **What comes back is never a saving** (T45), and never lowers the price paid. In Mes économies the total and each saving are the server's, already corrected (A13): the page adds and takes away nothing, and refuses an answer whose saving is neither the reference less what was paid, nor 0 for one given back. The sum shown is only what the partner confirmed it gave back of the price paid; the difference down to the final price is never in it.
- **Nothing kept on the phone** (T14): the receipt and the payment stay in memory, as they did.
- **Only its buyer** (T6): the same two reads as before; the page asks for nothing more.

## Difference from the frame

Handoffs 3 and 4 drew a receipt paid at the counter. The two states here have no frame of their own: they use F49's card and rows, with one more line.

## New words

None in Mes économies: « remboursés » is a confirmed refund's own word. None on the receipt: « Prix final », « Payé en ligne », « Payé au comptoir », « Voir mon paiement » and the refunds' lines are the words the plan's other pages have.

## Tests

- `tests/plan-pickup.test.tsx`, "its receipt": a deposit then the rest at the counter; everything paid online; what comes back, in each state, and not said once its payment can't be read; the help and the payment's page; a purchase at the counter reads no payment.
- `tests/receipt-words.test.ts`: what the card says, by eye and by ear.
- `tests/saved.test.tsx`, `tests/saved-words.test.ts`: a part given back, all of it, and one with no price to compare with.
- `tests/api-shapes.test.ts`: the contract's examples taken, and each sum that doesn't hold refused.

## Review

Two fresh reviews, one of the whole and one for privacy and money. No private data leaves the page. Corrected, each with its test:

- The sums showed without « Simulation — aucun argent réel » while the payment was being read, or couldn't be.
- A payment that couldn't be read was passed over in silence; the page now says so, with « Réessayer ».
- « Frais déjà inclus dans ce montant. » could have stood under a plan's final price, which holds no fee.
- A refund didn't say why the money comes back, nor that it waits for the shop's money.
- Reopened, the page could say where a refund stood an hour before.
- A receipt that says something is still owed after the handover is refused.
- The Lab's partial refund gave back a part of the deposit; Mon Bro's decision gives back all of it (FQ128).

Left as it is: a payment the partner takes back after the handover. The receipt is what the counter recorded at the handover (spec §14); the payment's page, one press away, says what became of it.

Mes économies was reviewed by a third on 27 December 2026. Corrected: it said « te sont revenus » and « Corrigé le … », which isn't true of a part given back (whose saving hadn't changed then; `app/st6-around` corrects that since), and it's now a confirmed refund's own words; a doubled full stop heard by a screen reader. Still open: a saving doesn't say whether its money is the simulated partner's (T44). The api lane adds it before any plan's purchase can be in that list, and the page then says « Simulation ».
