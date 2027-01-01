# Stage 6: six small corrections of the server

`claude/small-server-1798808398795655`, on 1 January 2027. No migration, and no dependence on another open pull request. The contract gains one field, for Studio alone. Its sources: spec §12, §13, §17, §20; M15, S06, B27, B30, B31, W03; T9, T22, T25, T28, T34, T37, T40, T42; FQ89, FQ127, FQ128, FQ166; ADR-102; A13.

## 1. « Déjà payé en ligne », on a plan that succeeded (M15)

The plan's page counted every piece handed over as paid online, whatever became of the money afterwards. `online_xof` now leaves out what went back after the handover: what a case gave back to the buyer, and what the partner took back, unless Mon Bro bears it, as « Argent de la boutique » already does. The purchase stays « retiré »: the product did change hands. What the counter collected stays too, since none of it goes through the partner.

It's read from the journal (`services/api/src/campaign-result.ts` `shareKept`): the shop's share, paid out or not, less what it gave back, what it was made to bear, and what the partner took back while nobody has said who bears it. So a part taken back counts as a part.

## 2. « Mes économies », when the partner had taken the payment back first (B27)

A product returned saved nothing (spec §20). That was read from the refund alone, and there's none when the partner took the payment back before the decision, or before its refund could leave (`coverTakenBack` cancels it). The decision now says it (`services/api/src/savings.ts` `gaveUp`), only when no refund will: otherwise the saving changes once the partner confirms that refund, as before (T34).

## 3. What a buyer may report before the pickup days (B30)

« L'article a un défaut » and « Ce n'est pas l'article prévu » were offered from the payment on, days before anyone could see the product, and such a report holds the sale. Before the plan's first pickup day, they aren't any more. « La boutique ne me donne pas l'article » and « La boutique me demande plus que prévu » still are, with « Autre »: a shop may say so at any time (FQ128). From that day, all four: someone who looks at the product at the counter may refuse it without collecting it. `createSupportCase` accepts what the page offers, so it refuses the same (`services/api/src/money/payment-reads.ts` `problemsOf`).

## 4. What a shop says of itself, while it's closed (B31, W03)

FQ166 and ADR-102 say that a shop closed on Mon Bro shows none of it. The server hid its words and its recording while it was suspended, and left them in its answer while its zone or its city was closed. The same rule now covers both (`services/api/src/authz/decide.ts` `presentationShown`), for the page and the recording. Its photos keep FQ89's rule.

## 5. Pieces given up at the last moment, in Studio (S06)

A plan's price falls with the pieces reserved and rises when some are given up (T28, T37). Studio's page now says how many pieces buyers who had paid gave up in the last hour they could (`left_late`): « Pièces annulées par des acheteurs dans l'heure avant la limite », when there are any. Nobody is named.

## 6. A handover with fewer pieces left than reserved (M17)

`redeemPurchase` already refuses it, and nothing moves (T22, T25). No test said so for a reservation of several pieces; one does now.

## 7. Tests

- `tests/src/pro/campaign-counter.test.ts`, « what the plan brought its shop, once money went back after the pickup »: a deposit and a full payment given back by a case, before and after the refund; and a payment taken back.
- `tests/src/support/case-corrections.test.ts`: what the shop keeps once two people have said who bears a payment taken back, before its payout and after.
- `tests/src/pro/campaign-savings.test.ts`, `tests/src/pro/purchase-cases.test.ts` (the instant the pickup days begin), `tests/src/pro/shop-presentation.test.ts` (a zone closed, then open again), `tests/src/pro/studio-campaigns.test.ts` (the millisecond the last hour begins, and a place never paid), `tests/src/counter/purchases.test.ts`.
- `apps/studio/src/plans.test.ts` and `apps/studio/e2e/plans.spec.ts`: Studio's line.
