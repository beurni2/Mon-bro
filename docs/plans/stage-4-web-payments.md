# Stage 4: Finances and Paiements, in Studio (`web/st4-payments`)

Slice 2 of `docs/plans/stage-4-web.md` (S09). Someone writes to Mon Bro: "j'ai été débité et je n'ai rien". Studio must say what the partner took, what Mon Bro knows and who acts next, without ever inviting a second payment. Built on the first part of the api lane's contract for Stage 4: `listStudioPaymentsToCheck`, `searchStudioPayments`, `getStudioPayment`, `checkStudioPayment`, and the overview's `finance`.

## 1. Where it is

A new area, **Finances**, between Assistance and Réglages, for administration and finance. It opens on « Paiements », its only page until the next slices.

- **« Paiements »,** `/finances/paiements`:
    - **A search,** first: one field for one whole reference, a payment's, a refund's, the purchase's, the partner's or the buyer's account's. Never a name or a phone number (T9, T13). It goes in the form to Studio's server, never in the address.
    - **« À vérifier »** under it: what's wrong in words, who acts next (« Le partenaire doit répondre » or « À vérifier par Mon Bro », studio §9.1), the shop, the amount, and since when. When the partner took another sum than asked, both are named, here and in the search's results. In the API's order: those someone here must act on, then the oldest. No total of money (studio §9.1).
    - **The result** takes its place: a line for each payment, with the way back to those to check. One found isn't opened by itself: the operator sees whose it is first.
- **One payment,** `/finances/paiements/<id>`: its reference and its state, then:
    1. **What to do,** beside the record (first on a phone): what's wrong, what it means for the buyer, who acts next, and « Vérifier le statut » while the API allows it.
    2. **« Montants »:** what was asked for the product, the fees, what the partner took, what was given back and what is still owed back. Each is a field of the answer; none is worked out here (T38).
    3. **« Achat »:** the product, the shop, the maximum and final prices, the pickup, and « Argent de la boutique »: its sum, where it stands, and every reason that holds it.
    4. **« Remboursements »:** this payment's, each with its reason and state. Their own pages come with slice 3.
    5. **« Ce qui s’est passé »:** each fact with its hour, what Mon Bro asked and what the partner answered told apart (studio §9.2).
    6. **« Références »,** each to copy (spec §24). The buyer is their account's reference alone.
- **« Vérifier le statut »** asks the partner about this very payment. It never starts another, so it has no confirmation, no reason and no key (the contract's own choice): pressed twice, it asks twice at most, and the API allows one question every 15 seconds. The page says what the reply was, then reads the payment again.
- **À traiter** gains the group « Finances », with « Paiements à vérifier ».
- **« Simulation — aucun argent réel »** stands on each of them, when the server says so (T44).

## 2. The words

One state, one label, from the contract's closed lists. « Confirmé » and « Remboursé » go with the partner's confirmation alone (T34).

| Payment | Label | | What's wrong | Label |
|---|---|---|---|---|
| `pending` | En attente | | `no_answer` | Résultat toujours attendu |
| `to_verify` | À vérifier | | `answers_disagree` | Deux réponses différentes du partenaire |
| `confirmed` | Confirmé | | `wrong_amount` | Montant différent de la demande |
| `failed` | Non abouti | | `not_asked` | Débit que Mon Bro n’a pas demandé |
| `reversed` | Repris par le partenaire | | `unknown_status` | Réponse du partenaire incomprise |
| | | | `mismatch` | Réponse qui ne correspond pas à la demande |
| | | | `taken_back` | Repris par le partenaire |

A payment confirmed too late or twice isn't one to check: it goes back whole, as a refund. Its page says « Ce paiement ne valide pas l’achat » (S09 / Débit sans place). A second debit for one payment says « Débit en double », and leads to the first.

**Never more than the partner said** (T34, T35). « Confirmé » is a payment's own state, never the partner's last answer, which is quoted beside it (« Dernière réponse du partenaire »). « Rien n’a été débité » is said on the partner's word alone. A question that got no answer says that nobody knows yet.

**« Partenaire », not « prestataire ».** studio §9.2 writes « Confirmation du partenaire reçue »; the app's screens say « prestataire » (ux §19, §20). Studio keeps one word throughout, the later specification's.

## 3. Choices

- **The search in the form, not the address.** A reference is no secret, but an address is kept by the browser, its history and any log. So going back from a payment opens the payments to check, and the search is typed again.
- **An answer that can't be read whole isn't shown in part:** the page says it's unavailable, rather than a sum without its state.
- **The action shows only when the answer allows it** (`can_check`).
- **The case and the statement's line** a payment is tied to join with slices 4 and 6.
- **Support doesn't open Finances.** It reads a payment on its case, in slice 4.
- **A role taken back while the page is open** takes the payment off the screen at the next question, not only the button (T6).
- **A blank text the contract lets through** (a network, a product's title, a note) is read as absent, rather than hide the whole payment.
- **Each payment opened is recorded by the server** (spec §24). The page says nothing of it, as elsewhere in Studio.

## 4. Tests first

- `src/payments.test.ts`: only the shown fields are kept, from the contract's own examples (T9); an answer that can't be read whole is refused; every state, reason and step of the contract has its words, and one it adds fails until it has them; which words may go with which state (T34); the reference sent as typed, less the spaces around it.
- `src/payment-steps.test.ts`: the search's and the check's every answer; the reference in the body alone; the check without words or key.
- `src/areas.test.ts`, `work.test.ts`: Finances for administration and finance, never support; the group in À traiter with its count.
- `e2e/payments.spec.ts`: the list, the search, each trouble, the sale and its refunds, each answer to « Vérifier le statut », a role refused, a payment missing; no id, name or number that isn't shown reaches the browser.
- The lists every page is in (`e2e/pages.ts`: before the scripts run, each size, the keyboard, its weight), `navigation.spec.ts`, `overview.spec.ts`.
- `ways-out.spec.ts` and `resend.spec.ts` list the forms that record something: neither form here does.

## 5. States

S09's rows in `design/reference/INVENTORY.md`, and Finances in `docs/plans/studio-redesign-map.md`.

## 6. The founder's guide

`studio-in-plain-words.pdf`, in the project's files, gains a page on Finances with this slice.

## 7. On `dev`

It merges before the API's own part (`api/st4-payments`), as earlier slices did. Until then the two pages say « Paiements indisponibles » on `dev`, and À traiter shows no Finances group. The payments to try are made by the api lane's script, with the founder's yes.
