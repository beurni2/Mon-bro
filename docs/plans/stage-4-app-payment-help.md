# Stage 4, app slice 3: help from a payment (B30 from B28)

Branch `app/st4-payment-help`, from `main` once slice 2 (`docs/plans/stage-4-app-payments.md`) is there. The stage's plan is `docs/plans/stage-4-app.md`: this is its section 4, row 3. Written on 25 December 2026, and corrected with what was built.

**Sources:** ux §13 (B19's « Obtenir de l'aide »), §15 (B30), §25, §26; spec §14, §17; T7, T9, T14, T34, T41, T42, T44, T48, T54; FQ72, FQ128. Frames: handoff 3's F51 to F55 (B30) and handoff 7's F03 to F07 (B28); no frame draws the form or the case about a payment.

**What it needs from the api lane:** nothing more. The first part of Stage 4's contract (its PR #371) has the case about a payment and the two fields of a payment this reads, `problems` and `case_id`. The API refuses such a case until the api lane's `api/st4-disputes`; the app reads sample cases until then.

## What a buyer sees

- **A payment's page.** Under the facts, « Obtenir de l'aide » (F03 to F06). Once a case about it is open, « Suivre mon dossier » in its place: the page's button when there's nothing to check (F07), a link under « Vérifier le statut » otherwise. One filled button at most.
- **The form,** B30's own: « Signaler un problème », the payment by our reference, the product, the shop and what was paid. Then « Quel est le problème ? », with only what the server takes now for that payment, in its order; none is chosen for the buyer. « Que s'est-il passé ? » and the photo come once one is chosen, so the page asks one thing at a time; the first choice brings them into view and says the field's name to a screen reader. When there's one thing to say (a payment just started), nothing is asked and the field is there at once.
- **The case.** The payment, the shop and the problem under its title, then everything B30 has: what's under way, the history, a precision, the decision, one appeal. « Voir le paiement » leads back.
- **A decision for the buyer:** « Décision de Mon Bro en ta faveur », what Mon Bro wrote, then « Payé en ligne », « Payé au comptoir » and « Remboursement décidé ». When the shop had already been paid: « Il partira quand la boutique aura rendu l'argent. »
- **A decision for the shop, or a case closed on the partner's word:** what Mon Bro wrote, and no sum.
- **Mes dossiers** lists it with the others.

| The server says | Words |
|---|---|
| `not_confirmed` | Mon argent est parti, mais le paiement n'est pas confirmé |
| `refund_missing` | Je n'ai pas reçu mon remboursement |
| `not_supplied` | La boutique ne me donne pas l'article |
| `asked_more` | La boutique me demande plus que prévu |
| `defective` | L'article a un défaut |
| `different` | Ce n'est pas l'article prévu |
| `other` | Autre problème |

## The rules it keeps

- **One case a payment.** The payment itself says which case it leads to (`case_id`), never the app's list. The form then says that one is open and leads there; one opened meanwhile from another phone is found the same way, once the server refuses. A lost answer sends the same command again, under its key, and the problem it said stays the one ticked, even if the payment has moved on since (T54). Another problem is another command.
- **No money in a case's words** (T34, T41). The case says what was decided. Whether it left, or came back, is on the payment's page alone, from the partner. So « Remboursement décidé », which stays true, and not « Remboursement dû », which wouldn't once the money is back. And a decision for the shop gives no sum at all: « Remboursement dû 0 F CFA » would be false for a payment another refund is still owed on.
- **Nothing about the shop's money** (T42). Reporting a problem with the shop holds what the shop would be paid. That's the shop's and Studio's to read: the buyer isn't told.
- **Simulated money says so** (T44) on the form, the wait for its photo, the case and the list.
- **Another's payment reads like none** (T7). Nothing of a case stays on the phone (T14).
- **A word added later** to the contract (a problem, a decision) isn't refused: the case is read and says nothing of it. A payment with no problem this version knows asks nothing, and « Autre problème » is what's sent.

## How it's built

- `src/api/shapes.ts`: `isCasePayment`; the kind `payment_problem` asks for its payment; `PAYMENT_PROBLEMS`; a payment's `problems` and `case_id`.
- `src/api/payments.ts`: `problems` and `caseId`. `src/api/support.ts`: a case's `payment`, and `openCase` with what the buyer reports (`CaseReport`).
- `src/requests/CaseFormFlow.tsx`: `?paiement=`; `src/requests/CaseFlow.tsx`: « Voir le paiement »; `src/requests/supportWords.ts`: the words above.
- `src/screens/Support.tsx`: the form takes what it's about (`type`) in place of two switches, and the question. `src/screens/Payments.tsx`: the way in.
- The fake API opens, lists and reads these cases as the contract describes them.

## Words no source gives

For the founder to read in the pull request: « Quel est le problème ? » and its seven answers, « Remboursement décidé », « Voir le paiement », « Un dossier est déjà ouvert pour ce paiement », « Rien n'a été envoyé : ce paiement a changé entre-temps. Choisis de nouveau le problème. », and, with nothing left to choose, « Rien n'a été envoyé : ce paiement a changé entre-temps. Regarde où il en est avant d'envoyer. »

## Tests

- `tests/payment-help.test.tsx`: the flows over the fake API: from the payment to its case and back; one thing to say; what's kept on leaving; a lost answer; a case that stands, before and after sending; a problem that no longer stands; another's payment and a guest; the button and the link; a decision that waits, then doesn't; the label with `simulated` true and false; nothing of the case on the phone, nothing the app doesn't know anywhere.
- `tests/support-words.test.ts`: the form's card, the case's lines, a decision for the buyer and for the shop, contested, closed without one, the list.
- `tests/api-shapes.test.ts`: the contract's two cases (`PAYMENT_CASES`), each missing field refused, a problem and a decision of a later version.

## The Lab

Six states: `B30-paiement`, `B30-paiement-probleme-choisi`, `B30-paiement-dossier-ouvert`, `B30-dossier-paiement`, `B30-remboursement-decide`, `B30-mes-dossiers-paiement`. The twelve pages of a payment gain their way to help.

## After the independent review

A fresh reviewer read the draft against the sources and broke it on purpose: 43 deliberate faults, 35 caught by a test. What changed:

1. **A case decided for the shop said « Remboursement dû 0 F CFA »,** while the same payment could still be owed another refund (T34, T41). It gives no sum now.
2. **« Choisis de nouveau le problème » could appear with nothing to choose,** when the payment's list had shrunk to « Autre problème ». The notice now says the payment changed, and asks for a choice only when there's one. The fake API follows the contract's rules for the list.
3. **On a small phone the field came below the fold,** with nothing to say so. The first choice brings it to the top and a screen reader hears its name; the reader's place doesn't move.
4. **A held try whose problem had left the list** showed greyed answers with none ticked. What was sent stays there, ticked.
5. **A case already open** no longer shows an empty field nobody can write in.
6. **A decision of a later version with `awaiting_recovery`** made the whole list unreadable. It's read, and nothing is said to wait.
7. **Without a connection,** the form says so before a problem is chosen too.
8. **The label over Mes dossiers** stands for the whole list, as Mes paiements' does: simulated and real money never share an environment (T44).
9. **Tests** for each of these, and for the eight faults that no test caught; two of them were code that did nothing, now gone.
