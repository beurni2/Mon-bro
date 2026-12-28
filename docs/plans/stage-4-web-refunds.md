# Stage 4: Remboursements, in Studio (`web/st4-refunds`)

Slice 3 of `docs/plans/stage-4-web.md` (S10; UX10; F12, F16). Mon Bro owes a buyer money and it hasn't arrived. Studio must say how much, why, what the partner was asked and what it answered, and offer the one next step allowed, without ever sending the same money twice (T41). Built on the api lane's contract for Stage 4, part 1: `listStudioRefunds`, `getStudioRefund`, `reconcileStudioRefund`, `followStudioRefund`, `relaunchStudioRefund`.

## 1. Where it is

« Remboursements » joins Finances, after « Paiements », for administration and finance.

- **« Remboursements »,** `/finances/remboursements`. One choice above the list: « À vérifier » first (no confirmation after 24 hours, FQ126; refused by the partner; an answer nobody understands, or that doesn't match), « En cours » (every refund not finished, those to check included), « Terminés ». A line for each: what's wrong or its state, its reference and product, the shop, the amount, since when the money is owed, and who follows it. The oldest first, as the API gives them. No total of money (studio §9.1).
- **One refund,** `/finances/remboursements/<id>`, laid out as ux §20 asks: the amounts, what happened, what the partner has, and beside them (first on a phone) the one next step.
    1. **What's wrong,** what it means, and who follows it with the next date to look at it.
    2. **One action at a time.** « Vérifier le statut » while the outcome isn't known (`can_check`). « Relancer le remboursement » only once the partner has said that this one gave nothing back (`can_resend`). The API never allows both.
    3. **« Suivi »,** once something is wrong with it or someone already follows it: whoever presses follows it from then, and chooses when to look again, with a note for Studio.
- **À traiter** gains « Remboursements à vérifier ».
- **A payment's page** (S09) links each of its refunds to its own page.

## 2. The words

« Remboursé » on the partner's confirmation alone (T34). The states are the payment page's (`docs/plans/stage-4-web-payments.md`).

| What's wrong | Label | What it says |
|---|---|---|
| `late` | Pas de confirmation après 24 heures | The buyer may already have it |
| `late`, and never sent (no `sent_at`) | Pas encore envoyé après 24 heures | The buyer is still waiting; it's sent automatically, not from here |
| `late`, and the partner's last word is `not_received` | Pas de confirmation après 24 heures | The partner never had it; Mon Bro sends the same one once more, keeps it for now, or doesn't send it any more, and when it can be made again here. Before a day has passed, the page says the same under « Aucune trace chez le partenaire » |
| `mismatch`, with `no_trace` | Aucune trace chez le partenaire | The partner had told us of it, so the buyer may have the money; and when it can be made again here. With a difference still open, that it's to be settled first; once the partner has taken the payment back, only that nothing leaves |
| `refused` | Refusé par le partenaire | The buyer received nothing from this refund |
| `refused`, with `no_trace` | Aucune trace chez le partenaire | The buyer received nothing from this refund (`docs/plans/stage-4-never-had.md`) |
| `unknown_status` | Réponse du partenaire incomprise | The buyer may have received it |
| `mismatch` | Réponse qui ne correspond pas à la demande | Another sum, currency or reference than asked |

A refund that waits for the shop's money (`awaiting_recovery`, FQ128) isn't late and has nothing to press: the page says what it waits for. One that waits for it again, since the partner never had it, reads the same, and can still be asked about (`docs/plans/stage-4-never-had.md`). One closed says why: another took its place, with a link to it, or the partner had already taken the payment back, so nothing is owed any more.

## 3. The three steps

- **« Vérifier le statut »** (`reconcileStudioRefund`): a reason, then the question about this very instruction. It sends no money and carries no key: pressed twice, it asks twice at most.
- **« Relancer le remboursement »** (`relaunchStudioRefund`): a reason, then the check before it's sent (studio §4.4), which names the sum, says that this refund is closed with nothing given back and that a new one leaves for the same sum. One key per version and reason (T54), the version read (`If-Match`). With no answer, the page says that the new one may already exist, and the same press can't make a second. Once made, the page leads to the new refund.
- **« Suivi »** (`followStudioRefund`): the date to look again among four, each written in full and counted from the API's time (T1): in 4 hours, tomorrow at 9:00, in 2 days, in a week; and a note of at most 500 characters. Under the version read; changed meanwhile, the page reads the refund again and says so.

What's typed in one form stays until that form's own press is done. A send with no answer is named until it's settled, whichever form was pressed since; a refusal says only what that send did, never that nothing was sent.

A role taken back, or a refund gone, takes it off the screen (T6, T7).

## 4. Choices

- **`still_refundable_xof` isn't shown.** It limits what the server may still give back (T39); nobody here acts on it, and one more sum would only confuse.
- **The refund's own reference,** never a case's (the inventory's KD12). Its case joins with slice 4.
- **No promised date** to the buyer or here (FQ126): only « Suivi »'s next look, for Studio.
- **For whoever made the purchase, or works in its shop** (FQ150; `docs/plans/stage-4-own-decisions.md`): in place of « Relancer le remboursement », that another person must make the new one, and why. Following it and asking the partner stay.

## 5. Tests first

- `src/refunds.test.ts`: the fields shown alone (T9); an answer that can't be read whole is refused; every value of the contract's lists has its words, and one it adds fails; « Remboursé » with the partner's confirmation alone (T34); the list's three choices and their queries; the four dates, over midnight and in branch time.
- `src/refund-steps.test.ts`: each answer to the three steps; the key kept for the same reason and version, changed with either; no second refund after a lost answer.
- `e2e/refunds.spec.ts`: the three lists; a late refund checked then confirmed; the partner unreachable (S10 / Prestataire injoignable); one refused by the partner, sent again after the check, pressed twice, with no answer then recorded; a follow-up; one that waits for the shop's money; a role refused; a refund missing; each size.
- `areas.test.ts`, `work.test.ts`, `e2e/pages.ts`, `navigation.spec.ts`, `overview.spec.ts`, and `resend.spec.ts`, which lists the forms that record something.

## 6. On `dev`

As for Paiements: until the api lane's part is there, « Remboursements indisponibles ».
