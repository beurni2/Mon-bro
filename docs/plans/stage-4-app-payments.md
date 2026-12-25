# Stage 4, app slice 2: a buyer's payments (B28; B04 / Paiement en attente)

Branch `app/st4-payments`, from `main` at `0525a0f59` (PR #371, the first part of Stage 4's contract; PR #368, the app's plan and handoff 7, before it). The stage's plan is `docs/plans/stage-4-app.md`: this is its section 4, row 2. Written on 25 December 2026, and corrected with what was built.

**Sources:** ux §13 to §15 (B19, B28), §05 (Accueil), §01 (Moi), §22, §26; spec §13, §15, §17, §20; T1, T7, T9, T14, T33 to T35, T38, T41, T44, T47 to T54; A13's app part, F12, F13. Frames: handoff 7's F01 to F07, with D2 to D9 of its check (`docs/design/handoff-7/check.md`).

**What it needs from the api lane:** the first part of Stage 4's contract, on `main` since its PR #371: `listMyPayments`, `getPaymentAttempt`, `checkPaymentAttempt`. The app reads sample payments of the simulated partner until Stage 6: nothing in it can pay.

## What a buyer sees

- **Accueil.** While a payment is being checked, one card, first on the page: « Paiement en vérification », « Acompte · 3 000 F CFA », « Ne paie pas une deuxième fois. », « Suivre ce paiement ». Several: the last started, then « Voir mes paiements ». No card when none is. It comes before a pickup due today: ux §05 moves both ahead of the rest, and names the pending debit first.
- **Moi.** One line, « Mes paiements », once there is one.
- **Mes paiements.** The last started first; the product, the shop and its zone, what was paid with its day, where it stands. The lines Mon Bro is checking are in bolder letters (F02).
- **A payment's page,** « Suivi du paiement », one page whatever became of it: where the money is, how much, one sentence at most, the sums that are known, then the facts.

| What the server says | Title | Under it | Sentence |
|---|---|---|---|
| `pending`, `to_verify` | Paiement en vérification | asked | Ne paie pas une deuxième fois. Tu peux quitter cette page. |
| `failed` | Le paiement a échoué | asked | Ta participation n'est pas confirmée. |
| `confirmed`, nothing given back | Acompte confirmé, or Paiement confirmé | asked | none |
| `confirmed`, no place, no refund made yet | Paiement reçu, aucune place disponible | asked | none |
| refund `due` | Remboursement à venir | the refund's | why it goes back; one that waits for the shop's money: Il partira quand la boutique aura rendu l'argent. |
| refund `in_progress` | Remboursement en cours | the refund's | why it goes back |
| refund `to_verify` | Remboursement à vérifier | the refund's | Mon Bro vérifie avec le prestataire. Late: Ce remboursement est en retard. Mon Bro vérifie avec le prestataire. |
| refund `confirmed` | Remboursement confirmé | « 5 000 F CFA remboursés », its day and hour | none |
| `reversed` | Annulé par ton opérateur | asked | Ta participation n'est pas confirmée. |

- **« Vérifier le statut »** is the page's only button, in the bar at the foot (D6), while the server says the payment can be checked. What came of a press is written over it.
- **Several refunds** on one payment, a price difference then a decision of Mon Bro's: the title is the one that most needs following (to verify, to come, under way, confirmed; the latest of them), and each other one has a line of its own with its amount, never one sum (T38). Why the title's refund goes back is then said right under its amount, before any other sentence. In the list, a line gives what the server says is still owed for that payment, as the contract puts it, under the least settled state.
- **The sums** each have a line: what was paid once a refund is the title, « Frais » above 0, « Montant débité » when the partner took another sum than asked, « Prix final », « À payer au retrait ». No line for what isn't known (D5).
- **Offline.** The page as last read, with its hour, and « Vérifier le statut » held.
- **Not read yet since the app was opened,** offline or on a connection that hangs: at once, from what the phone kept, Accueil's card with the reference in place of the sum; in Mes paiements, one line for each payment being checked; on its page, the reference, « Ne paie pas une deuxième fois. » and, without a connection, « Connexion nécessaire pour vérifier ce paiement. » (ux §26).
- **Not theirs, or not there:** « Ce paiement n'est pas disponible. » for both (T7).

## How it's built

- `src/api/payments.ts`: the operations; the summary's and the page's fields listed one by one (T9). A state or a refund's state this version of the app doesn't know is read as one being checked, never as confirmed, and a reason it doesn't know says nothing (the stage's plan, section 3). A refund closed with nothing given back isn't there.
- `src/api/shapes.ts`: guards that refuse « confirmé » or « remboursé » without the partner's time, and a place on a payment that isn't confirmed (T34, T35).
- `src/api/keys.ts`: every payment in memory only. On the phone, `unsettledPayments`: the id, the reference, and whether it's a simulation (so the label is right offline too, T44), of those being checked alone. It goes with the first answer that settles the payment, and at sign-out.
- `src/payments/paymentWords.ts`: every word, from the state, the refunds and the server's time. No screen decides one.
- `src/payments/PaymentsFlow.tsx`: the list, the page, Accueil's card, Moi's line. While a payment is being checked, its page and Accueil read it again every 15 seconds, in front and online only; a read that failed stops it, until the buyer reads again. « Vérifier le statut » asks once a press; it has no key, because the contract gives it none: it starts nothing, so pressing again only asks again. Of two answers, the later by the server's clock is shown (T1), and a read still out never brings back what a later answer settled. The server's wait is counted down.
- `src/screens/Payments.tsx`: `PaymentsPage`, `PaymentPage`, `PaymentCard`, and « Simulation — aucun argent réel », drawn from the answer's `simulated` alone (T44). Routes: `app/paiements/index.tsx`, `app/paiements/[id].tsx`.
- **Shared parts that changed:** `Rows` can go without a rule between its rows (`src/ui/Card.tsx`); `RowLink` holds more lines (`src/ui/RowLink.tsx`); `Stopped` and `Stale` take the page's own words (`src/screens/Daily.tsx`); three copies of one function are now `stoppedOf` (`src/daily/read.ts`). No other page's look changes.
- `tests/lab.test.ts` opens every frame the Lab names: ADR-075's update asked for it, since frames alone no longer start the `app` workflow.

## Not in this slice

« Obtenir de l'aide » and « Suivre mon dossier », on a payment, come with slice 3: F07's button waits for it. So do the case's own words. Paying again after a failure is Stage 6's.

## Words no source gives

For the founder to read in the pull request: « Remboursement à venir », « Annulé par ton opérateur », « Mon Bro vérifie avec le prestataire. », « Il partira quand la boutique aura rendu l'argent. », « Annulé par la boutique », « La boutique ne peut pas fournir le produit. », « Le montant débité n'était pas le bon. », « Décision de Mon Bro en ta faveur », « Montant débité », « Frais », « Vérification… », « Toujours en vérification. », « Le prestataire ne répond pas pour le moment. », « La réponse n'est pas arrivée. Réessaie. », « La vérification n'a pas abouti. Réessaie. », « Voir mes paiements », « Aucun paiement pour le moment. », « Ce paiement n'est pas disponible. », and what a page says while it opens or when it can't.

## Tests

- `tests/payment-words.test.ts`: each page's words in their order, against F03 to F07; for every refund state, reason, lateness and wait, « remboursé » only once confirmed, « en cours » only once the partner has it; each sum on its line.
- `tests/payments.test.tsx`: the flows over the fake API: Moi's line, the list, the label with `simulated` true and false, Accueil's card coming and leaving, one question a press, the server's wait, a refusal, the page and Accueil following by themselves and stopping, an older answer after a later one in each order, offline read and never read, what the phone keeps field by field, sign-out, another buyer's payment, no way to pay on any page.
- `tests/api-shapes.test.ts`: the contract's examples, 28 answers refused, a state not known yet, nothing kept but what the pages read.
- Deliberate faults, each caught by a test: the count is in the pull request.

## The Lab

25 states: Accueil's card (one, several, offline); Mes paiements (four, none, opening, failed, offline, never read); the page: being checked, checked without an answer, another sum, failed, confirmed (deposit, full), no place, refund to come, under way, confirmed, late, a decision of Mon Bro's that waits for the shop's money, taken back by the operator, offline, never read, not there. `B29-favoris-et-economies` gains the line « Mes paiements ».

## After the independent review

One fresh subagent read the whole slice, with throwaway tests over the fake API and 18 faults of its own. One must-fix, five should-fix, five small. It found no way to pay twice, no leak, and no page that says money was taken or returned without the partner's time.

- **Must-fix, fixed:** the check's answer, when it came after a later read, put « Acompte confirmé » back to « Paiement en vérification ». The later of the two by the server's clock now wins.
- **Accueil's card outlived the payment** when Accueil stayed open, when the page was left before the check's answer, or when an older read was still out: fixed. Accueil reads again every 15 seconds while its card is there, and the page's news cancels that older read.
- **The check carried a key the contract doesn't have:** removed, with the test and the sentences that relied on it.
- **On a connection that hangs, the kept reference appeared only after a minute:** it's now there at once.
- **The list adds two refunds of one payment:** kept, because the contract defines that sum as what's still owed. The page gives each. The api lane, asked, keeps it: the total never shrinks when one of the two changes state.
- **« Remboursement » is wider than the screen at the title's size and 200 % text:** the title is then a size smaller and its icon stands above it. The screenshots at 200 % are the proof.
- **Small, fixed:** the second of two payments was out of reach offline after a restart; « Annulé par ton opérateur » says what became of the buyer's place; a failed read no longer comes and goes every 15 seconds; tests for the card's place on Accueil, the words a screen reader hears, the bolder line, the busy button, and « Différence à te rembourser » once it's back.
- **Small, answered:** one label over a list that would mix simulated and real payments: no environment can (T44); a list of real ones alone has none, and a test says so.

## What the server's own answers showed (25 December 2026)

Branch `app/st4-real-answers`. The api lane saved what its server answers for payments, refunds and cases, 44 bodies made on throwaway databases with the simulated partner. Each went through the app's own checks (`src/api/shapes.ts`) and its page was drawn from it, by a throwaway test that isn't kept. All 44 pass, and two pages read badly:

- **Two refunds on one payment.** After a final price, a decision for the buyer makes a second refund beside the difference. The page gives the one to follow at the top and the other a line under the sums, but the reason stood last, right under that line: « Remboursement confirmé 7 500 F CFA », then « Décision de Mon Bro en ta faveur », which is why the 139 000 F CFA came back. The reason now stands at the top with the refund it explains, as soon as there's another. A payment with one refund keeps it under the sums, where handoff 7 draws it (F07). `paymentViewOf` says which (`reasonFirst`).
- **« Mes dossiers »,** in `docs/plans/stage-4-app-payment-help.md`: only their number and their hour told two cases about one payment apart.

**One new Lab state,** `B28-deux-remboursements`: both refunds back, the page that read badly.

**Known limit:** when the difference is the one at the top, because the partner's answer about it is missing, the decision's refund is a line below with no reason. Nothing false is said, and the buyer's case explains the decision. For the next handoff, if it proves to matter.

No new words. Tests: `tests/payments.test.tsx` "two refunds: why one was decided is read with it, never under the other's line", `tests/payment-words.test.ts` "the reason is the top refund's own, said once beside it, whatever the others are" and the words' order, `tests/payment-help.test.tsx` "two cases about one payment are told apart by their problems, on the page and aloud (FQ130)", `tests/support-words.test.ts` for the list's lines.
