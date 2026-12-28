# Stage 4: Versements aux boutiques, in Studio (`web/st4-payouts`)

Slice 5 of `docs/plans/stage-4-web.md` (S11; F14's second half; FQ23, FQ124, FQ125, FQ129). A buyer has collected their product, two days have passed and nothing blocks the sale: the shop is to be paid. Studio must say who gets how much and on which account, send it once, and say where each payout stands on the partner's word alone. Built on the api lane's contract for Stage 4, part 3: `listStudioPayouts`, `getStudioPayout`, `previewStudioPayouts`, `sendStudioPayouts`, `reconcileStudioPayout`, `listStudioHeldSales`.

## 1. Where it is

« Versements » joins Finances, after « Remboursements », for administration and finance.

- **« Versements aux boutiques »,** `/finances/versements`. One choice above the list: « À envoyer » first (the payouts the server prepared), « À vérifier » (no answer, one nobody understands, one that doesn't match), « Envoyés » (waiting for the partner), « Terminés » (« Réglé », or refused). A line for each: the shop and its zone, the payout's reference, the account it goes to (the network, two digits, in whose name), the sum and its date. A shop may have several to send: the partner pays so much at once and no more, which one line says under the list and at the last look, when a shop there has several (`docs/plans/stage-4-payout-ceilings.md`). Under « À envoyer », one button: « Vérifier et envoyer ces versements ». No total of money on the list (studio §9.1).
- **« Envoyer les versements »,** `/finances/versements/envoi`, or `/finances/versements/<id>/envoi` for one alone: the last look (S11 / Approbation), section 3.
- **One payout,** `/finances/versements/<id>`: its sum, its shop and account with the date the partner verified it; the purchases it pays; what the partner holds for that shop; what happened; its references. Beside them, the one next step: « Vérifier et envoyer » while it's to be sent, « Vérifier le statut » when its outcome isn't known. A payout refused has nothing to press: its purchases go into a later one, prepared by the server.
- **« Argent bloqué ou en attente »,** `/finances/versements/bloques`: the purchases whose money can't be paid yet, for every shop or for one. Two lists: « Bloqué », with every reason and the way to where it's settled, or, for the two that hold the whole shop, who sees to its account and where its restriction's reason is (Stage 8 ends one); « En attente », for the pickup or the 48 hours after it. No button releases anything (T43), and one sentence says so.
- **À traiter** gains « Versements à envoyer » and « Versements à vérifier », once the API counts them.
- **A shop's question about a payout** (S07) leads to that payout.

## 2. The words

« Réglé » on the partner's confirmation alone (T34).

| State | Label |
|---|---|
| `preparing` | À envoyer |
| `preparing`, with `refused_before` at two or more | À envoyer, and « Argent déjà refusé 2 fois par le partenaire »; on its page and nowhere else, what to do: « Il peut encore refuser. Demandez-lui pourquoi, avec la référence du dernier versement refusé. », and the way to that one (`docs/plans/stage-4-payout-ceilings.md`) |
| `sent` | Envoyé au partenaire |
| `paid` | Réglé |
| `to_verify`, `no_answer` | Résultat toujours attendu: the shop may already have the money, and is never paid a second time |
| `to_verify`, `no_answer`, and the partner's last word is `not_received` | Résultat toujours attendu: the partner never had it; the same one leaves once more, is kept for now, with each reason and where it's settled, or doesn't leave any more (`docs/plans/stage-4-never-had.md`). Before a day has passed, the page says the same under « Aucune trace chez le partenaire » |
| `to_verify`, `mismatch`, with `no_trace` | Aucune trace chez le partenaire: the partner had told us of it, so the shop may have the money; and when its sales can leave in another. One closed already reads the same when the partner told us of it since, then lost it: it's closed the same way once more |
| `to_verify`, `unknown_status` | Réponse du partenaire incomprise |
| `to_verify`, `mismatch` | Réponse qui ne correspond pas au versement |
| `refused`, `account` | Refusé : compte de la boutique à revoir |
| `refused`, `other` | Refusé par le partenaire: its purchases may leave in another payout |
| `refused`, `other`, with `no_trace` | Aucune trace chez le partenaire: the same |
| `refused`, with a difference not settled | Versement peut-être payé malgré tout: the partner's statement shows it paid, so its purchases wait and are never paid twice (F13) |

An account is « Réseau A · +226 •• •• •• 42 », never its number (T13), with « Au nom de la boutique » or « Au nom du propriétaire » (FQ129).

## 3. Sending (FQ124)

- **The sums are the server's,** asked each time the page is read (`previewStudioPayouts`), a hundred payouts at most; past that, the page says that the others go in a second sending. Nothing is ticked, typed or added up here (T38).
- **One button,** « Envoyer ces 2 versements », under who gets how much, on which account, the total as the API gives it with how many shops it's for, each counted once, and « Un versement envoyé ne peut plus être annulé. ». A payout that can't leave any more is named apart, by its shop and its reference, with why.
- **All of them or none.** The page sends the preview's id. When a sum or an account moved, or after its ten minutes, nothing leaves: the page says so and shows the new sums.
- **Once (T54).** One key for a preview: a double press, or the same press after a lost answer, sends once. With no answer the page says that they may have left, keeps the preview past its ten minutes, and stays in doubt until that key is answered. A page opened anew can't know of a lost answer: when it can't read the sums it never says that nothing left, and with nothing to send it leads to « Envoyés ».
- **Sent isn't paid.** « Versements envoyés au partenaire »: the partner still has to confirm.

« Vérifier le statut » takes a reason, asks the partner about that very payout and moves no money, as for a refund.

## 4. Choices

- **No ticks to choose some of the payouts.** The daily list is sent whole; one alone is sent from its own page. Leaving one out has no reason of its own: what must wait is held by the server.
- **The fees** show only when there are some: there are none before the partner's contract (FQ21).
- **What the partner holds for a shop** adds up from the API's own four sums; a sum of nothing isn't listed.
- **A difference with the partner** is named by its reference; its page comes with slice 6 (S12).
- **For whoever works in the shop** (FQ150; `docs/plans/stage-4-own-decisions.md`): in place of « Envoyer ce versement », that another person must send it. Among the payouts of the day it stays, under « Ne partent pas », and the others leave.

## 5. Tests first

- `src/payouts.test.ts`: the fields shown alone (T9, T13); an answer that can't be read whole is refused; every value of the contract's lists has its words, and one it adds fails; « Réglé » with the partner's confirmation alone (T34); every state is in one list.
- `src/payout-steps.test.ts`: the sending names the preview alone; the key kept after a lost answer; each refusal; a question carries a reason and no key.
- `e2e/payouts.spec.ts`: the four lists; money refused before, and two payouts of one shop; the last look, sent once though its answer was lost; something moved, or time ran out; one that can't leave; a role taken back; one payout in each state; the money held, for all shops and one; each size.
- `areas.test.ts`, `work.test.ts`, `e2e/pages.ts`, `navigation.spec.ts`, `overview.spec.ts` and `resend.spec.ts` gain the new pages and the form that sends.

## 6. On `dev`

As for Paiements: until the api lane's part is there, « Versements indisponibles ». A simulated sending on `dev` still waits for the founder's own yes.
