# Stage 4, web: correcting our accounts (S12, S07)

The second pull request of S12, `web/st4-corrections`, on the contract's part 3 (`docs/plans/stage-4-contract.md` section 3; `packages/contracts/src/schemas/studio-corrections.ts`). The first is `docs/plans/stage-4-web-statements.md`. Sources: spec §16, §17, §19; ux §20; F13; FQ127; T38, T40 to T43, T54.

## 1. What the founder can do

Only the partner says that money moved (T34). When its word doesn't explain a difference, a person says what happened, among the answers the server offers, and **another person approves it** (FQ127). Nobody types a sum, an account or an order (T43).

- **« Corriger nos comptes »,** `/finances/differences/<id>/corriger`, from the difference's page: one of the corrections offered, each with what it would do in the server's own sums, and why. Nothing moves yet.
- **The same page, once a correction waits:** « Correction à approuver »: what it would do, who proposed it and why, the proofs when there are some, then « Approuver la correction » or « Refuser la correction ». Whoever proposed it can't approve it: they may only take it back.
- **« Rendre cet argent »,** `/finances/differences/<id>/rendre`: money that no order holds goes back to whoever paid it, by a refund that S10 follows. One person does it.
- **A payment the partner took back** (S07): `/assistance/dossiers/<id>/corriger`, the same page for who bears it, the shop or Mon Bro, with the words the shop will read once it's approved; or, for a payment no shop had anything of, the case's conclusion, which the team alone reads. When an earlier correction settled part of it, the page says what's left.
- **In « Dossiers »,** the case whose correction waits says « Correction à approuver » (`correction_waits`), so whoever may approve it finds it.

## 2. The words

| Correction | Its name | What it says it does |
|---|---|---|
| `keep_ours` | Nos comptes sont justes | Nothing changes on our side: the partner corrects its own |
| `match_payment` | Compter ce paiement pour son achat | The sum, the order's reference, and what goes back to the buyer |
| `partner_fee` | Frais gardés par le partenaire | The sum, which Mon Bro pays |
| `loss` | Perte à la charge de Mon Bro | The sum lost, which neither the shop nor the buyer pays |
| `shop_bears` | À la charge de la boutique | What comes off its share, what it has to give back, and what's left to settle |

- **One question for all of them:** « Comment régler cette différence ? », and « Qui paie cette somme ? » for a payment taken back.
- **What a correction frees** is said once under the choices when they all free the same: the shop's share « ne seront plus bloqués », never that it will be paid, since a sale may still wait for its pickup or its 48 hours; or that it stays held for another reason.
- **What a refused, outdated or taken-back one would have done** stands under « Ce qui était proposé », since it never happened.
- **The shop's share on a payment taken back** says « Rien » alone, on S07 and S09: « tout revient à l'acheteur » is wrong once the partner itself took the money back.
- **One that needs the partner's written answer** can't be chosen: it says so, with the way to « Joindre une preuve ». Where each of them needs it, that's said once, under them all.
- **While another refund or payout must be answered first** (`options_wait_for`), the record's page says which one, with its link. On a payment taken back, the payment itself may come first: while the partner is asked about it again, nobody approves a correction, and whoever didn't propose it reads « Vous ne pouvez pas approuver cette correction pour le moment. » Until the API names the payment there (its next slice, which Studio reads already), the page tells one's own proposal by the operator's name.

## 3. Choices

- **A page of its own for each,** as for « Décider » and « Joindre une preuve »: the record's page keeps to what's known and where it stands.
- **Proposing asks for no second look,** since nothing moves before somebody else reads it. Approving shows everything it would do on the same page as its button, and asks for a written answer first.
- **The two buttons are never both there for its author:** « Annuler ma proposition » is the only one, and leaving says where it goes, so that « Annuler » is said once. The correction is then « Annulée », by them: `src/operators.ts` keeps, of who decided a change, that they had proposed it, before every operator's id is dropped (T9).
- **Sent once** (T54): one key while the words are the same, and the version read. Without an answer the page holds the words as they were sent, and the only press left is the same one.
- **What changed meanwhile** (`PREVIEW_STALE`, `STATE_CONFLICT`, `VERSION_CONFLICT`) moves nothing: the record is read again, and what was typed stays. A note written for one correction never stands under another: it's kept beside, to copy.
- **A receipt counts only if it holds what was sent:** the proposal of that kind, waiting; the correction decided that way; the difference settled by money given back.
- **Support reads none of it:** the API gives it neither options nor corrections, and its case page shows the resolution alone.
- **For whoever made the purchase, or works in its shop** (FQ150; `docs/plans/stage-4-own-decisions.md`): in place of « Régler cette différence », and on « Corriger nos comptes », « Rendre cet argent » and « Joindre une preuve », that another person must settle it, and why. What may be chosen, and when, isn't said to them.

## 4. Tests first

- `src/corrections.test.ts`: every kind and state of the contract has its words; each example's effect is said whole, every franc of it, and no sum is worked out; an answer that can't be read whole is refused; a sum, an account or an order never leaves in a body.
- `src/correction-steps.test.ts`: propose, approve, refuse, give back: the key and the version sent, a lost answer, each refusal, and a receipt that is another's.
- `e2e/corrections.spec.ts`: F13 to its end (proposed by one, approved by another, one sale freed), the author who can only cancel, the proof that's missing, money given back once though its answer was lost, a payment taken back that its shop bears; support, who sees none of it; each size.
- `areas.test.ts`, `e2e/pages.ts` and `roles` gain the pages and the four commands.

## 5. On `dev`

« Différences indisponibles » until the api lane's `api/st4-reconciliation`.
