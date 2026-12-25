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
- **Mes dossiers** lists it with the others, by its payment, its shop and its problem: since FQ130 one payment may have two cases, and only their number and their hour told them apart (`app/st4-real-answers`, found in the server's own answers of 25 December 2026).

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

- **One case a payment,** and since FQ130 one more about the shop (the last section). The payment itself says which case it leads to (`case_id`), and what may still be reported (`problems`), never the app's list. With nothing left to report, the form says that a case is open and leads there; one opened meanwhile from another phone is found the same way, once the server refuses. A lost answer sends the same command again, under its key, and the problem it said stays the one ticked, even if the payment has moved on since (T54). Another problem is another command.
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

## A problem with the shop, beside another case (FQ130)

Branch `app/st4-second-problem`, 25 December 2026, after the slice merged. The api lane builds the server's part with its disputes (`api/st4-disputes`, not on `main` yet). FQ130 is its question, with this default until the founder answers.

**Why.** Only a problem with the shop holds what the shop would be paid (T42). A buyer whose open case is about something else, a refund that didn't come or « Autre problème », could then see the shop paid with no way to say that the goods were broken. So the server still takes the shop's four problems beside such a case. The payment then has `problems` and `case_id` together. `case_id` leads to the case about the shop once there is one.

**What a buyer sees.** On the payment's page, « Suivre mon dossier » as before, and under the facts a link, « Signaler un problème avec la boutique ». It opens the same form, with only what the server still takes. Once that case is open, the link is gone.

**The rules it keeps.**
- The app decides nothing: the link is there when the server names both, and gone otherwise. While the server names nothing beside a case, as today, no page changes.
- The form says « Un dossier est déjà ouvert pour ce paiement », and leads there, when nothing is left to report, or when the problem said is one the server no longer takes beside that case: reported from another phone, or by a try whose answer was lost. It doesn't ask for another problem instead: that would push a buyer whose refund is late to accuse the shop.
- From the link, nothing is chosen. What a lost try kept, its photo included, was about something else, and goes. Words that were never sent stay.
- A payment with one thing to say keeps what was said like a choice, so the two rules above hold for it too.
- The buyer isn't told why the shop's problems stay open (T42).

**A new word,** for the founder to read in the pull request: « Signaler un problème avec la boutique ». It holds because FQ130 leaves only the shop's problems beside a case.

**Tests:** `tests/payment-help.test.tsx`, seven new ones. Two older ones now open the other case about the shop, because a case about something else no longer closes the form. The fake API follows the rule. **The Lab:** `B28-probleme-avec-la-boutique`.

**After the independent review.** The first draft answered a second try about the same thing with « Rien n'a été envoyé… Choisis de nouveau le problème », and offered only the shop's: the buyer lost sight of a case that was open. It also guessed that a lost try's words were in a case, and could erase words that were in none. Both are gone, and the form is simpler for it. The link was « Signaler un autre problème », the form's own « Autre problème » said twice.
