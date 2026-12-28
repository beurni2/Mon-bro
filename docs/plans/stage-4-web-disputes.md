# Stage 4: a case about money, in Studio (`web/st4-disputes`, `web/st4-decisions`, `web/st4-proofs`)

Slice 4 of `docs/plans/stage-4-web.md` (S07; F14's first half; FQ71, FQ72, FQ128), in three pull requests: reading and working a case; deciding about its money; and attaching a proof, a form S12 uses too. Built on the api lane's contract for Stage 4, part 2.

A buyer says « la grille du ventilateur est cassée ». The shop's money for that sale waits. Studio must hear both sides, tell neither what the other wrote, and end it with one decision whose sums the server gives.

## 1. Where it is

In Assistance → « Dossiers », where cases already are: the same list, the same page, taken as today. Nothing new in the menu. Finance joins once the server opens the cases to it (`api/st4-disputes`): « Dossiers », with the cases about money alone (FQ71), and « Dossiers sur un paiement » in À traiter.

- **The list** gains the new kinds in its « Type » filter, a shop's name where a case has no buyer, and one line under the state when something is dated: « Attend la réponse de la boutique », or the buyer's next news.
- **A case leads to its payment** (S09), for the roles that read it, and the payment to its refunds (S10). A payment and a refund name the buyer's case about them, open or resolved, under their head: a link for the roles that read cases, its reference alone for the others.

## 2. The first pull request: read it, and work it

**The kinds, in words:**

| Kind | Title |
|---|---|
| `payment_problem` | Problème sur un paiement |
| `money_recovery` | Argent à récupérer |
| `shop_sale`, `shop_payout`, `shop_restriction` | Question d'une boutique: sa vente, son versement, sa suspension |

**On the page,** after what it concerns:

- **« L'argent de ce dossier »:** what the buyer reports, what the partner took, what went back, what's left to give back; the shop's share and what holds it; what was paid at the counter, said to stay between them. Each sum is the API's (T38). « Remboursé » on the partner's word alone (T34). A sale reported again after its decision: that this case doesn't hold that money, and why (FQ145).
- **What the shop owes,** when it had already been paid: the sum, the reference it must give, and that the buyer's refund waits for it (FQ128). Never said to be taken from its next payouts.
- **« La boutique »:** its own reference, the question that waits with its date, its answer, its photos as short-lived links (T14).
- **« Preuves »:** what the team attached, with who and when. Support reads that a file is there; finance and administration alone open it (T14).
- **« Décision »,** once there is one: what it says, what became of the product, and what each side was told. One that waits for a payout's answer says so, and that neither the buyer nor the shop reads it yet (ADR-077). One changed after the buyer's appeal says that too.
- **A payment the partner took back** after the handover: the sum, and what the shop received at its counter. It ends by itself, or by a correction (S12).

**What can be done,** each folded in its own row as today:

- **« Écrire à la boutique »:** a message, or a question it has two days to answer, while the API's `can_ask_shop` says so: never while a question waits. Above the field: « N'écrivez ni le nom, ni le numéro, ni les mots de l'acheteur, et ne parlez pas de ses photos : la boutique ne les voit pas. » (T9) About a sale reported again, that a question holds its money until the decision (FQ145).
- **« Donner une date à l'acheteur »:** when they'll have news, among the four dates of « Suivi » (S10). A date for news, never for money (FQ126).
- « Ajouter une note interne » and « Écrire à l'acheteur » stay as they are.

A case about what the shop supplied isn't closed by « Résoudre le dossier », and one about money to get back ends by itself. While the API's `can_decide` says that a decision is open, the page says that it comes next, until the second pull request brings it. A case its shop alone contests is resolved for its buyer: nothing is written to them.

## 3. The second pull request: decide it

- **« Décider »,** an administrator's. The page first asks the server what each end would move (`previewStudioCaseDecision`), then shows the two:
    - **« Remis comme convenu »:** the buyer gets nothing back, and this case no longer holds the shop's money. What still holds it is named. One that held nothing says that it changes nothing of that money (FQ145).
    - **« Pas fourni comme convenu »:** what goes back to the buyer, and what the shop loses, or owes if it was already paid.
- **Then** what the buyer reads, what the shop reads, and the internal reason; a last look; one button. No sum is ever typed (T43).
- **The preview ends after ten minutes,** or when a sum moves: the page asks for a new one, shows it, and keeps what was typed. Nothing is decided on old figures. When someone else decided meanwhile, the page says so, that this send changed nothing, and shows the words typed.
- **A payout on its way:** the page says that the decision is kept, and applied once the partner has answered.
- **Appeals.** The buyer's: answered as today, or turned into « Pas fourni comme convenu » by the same preview (FQ128). The shop's: read, answered and kept; the page says that it moves no money.

**The third pull request, `web/st4-proofs`:** « Joindre une preuve », a photo or a PDF such as the partner's written answer, with a note. Private for good (T14). Its list, « Preuves », is on the page from the first one.
- **For whoever made the purchase, or works in its shop** (FQ150; `docs/plans/stage-4-own-decisions.md`): the case whole, and in place of every step, here and on each step's own page, that another person must handle it, and why; « Rien à faire sur ce dossier. » once it waits for nobody.

## 4. Never

- The shop's side to the buyer, or the buyer's to the shop: two fields, two buttons, each naming its reader (T9).
- The partner's references on this page: support reads it, and they are finance's (S09).
- A button that releases the shop's money by hand (T43), or a sum to type (T32).

## 5. Tests first

- `src/cases.test.ts`: every kind, state, problem, reason and step of the contract has its words, and one it adds fails; a case without a buyer, or without a statement, is read whole; a field Studio doesn't show never leaves the server.
- `src/case-steps.test.ts`: each new step, its key and its version; a lost answer, sent again under the same key; an upload that isn't ready.
- `src/decide-steps.test.ts` and `src/case-decision.test.ts` (second): the sums sent are never typed; an expired preview, and one whose sums moved, decide nothing. A double press decides once: `e2e/forms.spec.ts`.
- `e2e/cases-money.spec.ts`: Ben's broken fan from his report to the decision (F14's first half); Debby's, where the shop was already paid; her refund that never came, closed on the partner's written answer; a shop's own question; finance, who sees these cases and no other; each size.
- `e2e/resend.spec.ts` and `e2e/pages.ts` gain the new forms and pages.

## 6. Settled with the api lane, 25 December 2026

- Finance's list, without a filter, answers the cases about money alone.
- `getStudioSupportCase` says what may be done now: `can_ask_shop`, and `can_decide` for whoever may decide.
- `web/st4-disputes` reaches `main` before `api/st4-disputes` opens these cases on `dev`: today's page doesn't read a case without an account.
