# Stage 4, app lane: payments, refunds, the shop's money and its cases

Written on 25 December 2026 by the app thread, once the founder had started Stage 4 (03:46 UTC: "in the meantime you can start stage 4"). The api lane keeps the index, `docs/plans/stage-4.md`, and its own plan, `docs/plans/stage-4-api.md`; the web lane writes `docs/plans/stage-4-web.md`.

The scope is `docs/MILESTONES.md`, Stage 4, "app": Mes paiements (B28), support from a payment (B30), Espace Pro's finances (M18) and its cases (M19). The stage ends in Gate B, with Stage 3.

**No real money moves in this stage** (T44). Every payment, refund and payout comes from the simulated partner on `dev`, and every page that shows one says so. Nobody can pay from the app before Stage 6, when buyers join a Plan d'offre; until then these pages read sample payments.

**The founder's standing rule shapes every page** (23 December 2026, 01:53 UTC): the buyer's app and Espace Pro must be "very simple and easily understandable". Section 2 says what that removes here.

## 1. Where it starts

- **What the app has:** Moi, whose lines appear once they hold something (Favoris, Mes économies); a buyer's cases from start to appeal (B30: `src/screens/Support.tsx`, `src/screens/MyCases.tsx`); the receipt (B24); the shop's sales and counter (M16, M17); its reservations (M12); its verification and its restrictions (M02); the SMS code and its waits (B02).
- **What the server has:** the right `view_settlements`, held by the owner and the finance role; buyers' cases, whose two online amounts are always 0 today. No payment, refund or payout, no case of a shop's: all of it is the api lane's two contract parts.
- **Frames:** B19 / Paiement en vérification and B21 / Prix final (handoff 0) show a payment before the founder's rule. Handoff 7 draws the payment's page again, plainer, and the pages that have none.

## 2. What a person sees, kept simple

**A buyer**
1. A payment being checked comes first on Accueil (T53): « Paiement en vérification », its amount and « Ne paie pas une deuxième fois. ». Touching it opens the payment. It leaves once the partner has answered.
2. « Mes paiements », one line in Moi, there once a payment exists. The list, newest first: the product, the shop and its zone, « Acompte · 3 000 F CFA · 5 décembre », and where it stands.
3. **One page per payment,** the same from the first second to the last refund. Its title is where the payment stands; under it one amount and at most one sentence; then the facts in lines: paid, final price, what's left to pay at pickup, the date, the network, the reference. A refund is a line of its payment, never a payment of its own.
4. At the bottom, « Obtenir de l'aide ». It opens the form B30 already has, with the payment's reference filled in. A case already open: « Suivre mon dossier » in its place.
5. When Mon Bro decides for the buyer after the shop was already paid, the case says that the refund is decided and waits for the money to come back. It never says « Remboursement en cours » before a refund has left.

**A shop**
1. In Ventes, one line for the owner and the finance role: « Argent de la boutique ». A finance role, whose Accueil is empty today, finds it there too.
2. **One page:** what the partner still holds for the shop, and what was paid out: « Fonds confirmés auprès du prestataire » and « Montant réglé » (spec §18's words). Under the first, the sums it's made of: ready to pay out, on its way, waiting, blocked. Under the second, the payouts it's made of, newest first. A sum of 0 isn't shown, and no amount is written twice. Two lines stand apart, because that money isn't the shop's yet, or isn't at all: a plan whose price isn't final, and what is owed back to customers.
3. « Bloqué » opens what is blocked, sale by sale, with one plain reason each and the way to its case when there is one. When only some sales are blocked, the page says that the others are paid out as usual (T42). When everything is (the payout number not yet checked, the shop restricted), it says that instead, and what to do.
4. « Compte de versement »: the mobile money number that receives the payouts, by its last two digits. The owner changes it with a code sent by SMS; payouts then wait, and the page says until which day.
5. « Assistance » in Boutique, once the shop has a case, holds them all. A shop opens one from a sale, a blocked sum or a restriction, with the form buyers have. When a customer reports a problem, « 1 question de Mon Bro » comes on the shop's Accueil, in « À faire maintenant », because it has two days to answer and no push yet. The shop reads the reason, its own sale and the question, answers with words or a photo, and reads the decision, which it can contest once.

**Left out on purpose,** for the founder to see with this plan:
- the filters « payé, en attente, remboursé » that ux §15 puts on Mes paiements: the list is short and each line says where it stands. They come back if lists grow long;
- totals on the buyer's side (all paid, all returned), charts, and an export for the shop;
- a page for each payout: its line says the day and the amount;
- the way from a payment to its purchase or its receipt: nothing in this stage is bought with these payments, so it comes with Stage 6;
- what Mon Bro keeps from a payout: no fee is agreed yet. The day one is, the payout's line says it;
- a promised date on a refund, because the partner gives none yet (the api lane's FQ126);
- a general question from a shop: ux §26 asks for a case on an order or a restriction, and a payout is added;
- « Corrigée ou remboursée » in Mes économies (B27; A13's second half): a saving belongs to a purchase paid at the counter, and nothing paid that way can come back through the partner. The first that can is Stage 6's, so it goes there (the api lane's index says the same);
- anything that moves money: no page here pays, refunds or asks for a payout.

**Where this differs from spec §18's table:** it puts disputes in Ventes and the payout account in Boutique. Here, « Contestés » in Ventes leads to the case as before, but the list of all cases is in Boutique with the shop's other settings, as Moi holds a buyer's; and the payout account opens from the page that shows the payouts, where a shop will look for it.

## 3. The rules that shape it

- **Only the partner's evidence counts** (T34). The app shows the state the server sends and works nothing out from an amount, a date or a tap. A state it doesn't know is read as « en vérification », never as confirmed.
- **« Remboursé » has one source** (T41): a refund whose state is `confirmed`. Due, in progress and to be verified each have their own words, and a test reads every page's text for each state.
- **Never a second payment** (T33). While a payment is being checked, no page offers to pay. « Vérifier le statut » asks the partner about that same payment, at most every 15 seconds; the server also asks by itself, so the page is right without a press.
- **Whole francs, kept apart, added by nobody here** (T38). Deposit, refund, fees and what's left to pay at the counter are separate lines. Every total is the server's; the app adds and subtracts nothing.
- **Simulated money says so** (T44): the label comes from the `simulated` field of each answer, never from the build or the address of the server, so it can't be forgotten or left behind.
- **A deposit is never said to be lost** (T43), whatever happened to the pickup.
- **Each reads their own** (T6, T7, T9, T10, T20). A buyer reads their payments alone. The owner and the finance role read the branch they're in; a cashier or a sales clerk sees neither the line nor the page. A shop never reads a customer's name, number, network, payment reference, words or photos. A finance role at one branch never sees another branch's sums, though one account receives both branches' payouts. A payout number shows its last two digits only, because the whole number is in no answer. Someone else's payment or case reads like one that doesn't exist.
- **What the phone keeps** (T14, T52): for a payment still being checked, its reference alone, until the partner has answered or the buyer signs out, so that the app reopened offline still says « Ne paie pas une deuxième fois. » with that reference and « Connexion nécessaire pour vérifier ce paiement. » Every other payment, the shop's money and the cases stay in memory: what was read stays on screen with its time, and a page opened offline says it needs the connection, as the others do.
- **No page promises a message** (T61): push comes in Stage 5.

## 4. The slices, in order

One branch and one pull request each, from `main`, through the usual loop. A slice is built and tested on the fake API as soon as its part of the contract is on `main`; its pull request says when it was tried on `dev`.

| # | Branch | What | Needs | Done when |
|---|---|---|---|---|
| 1 | `app/st4-plan` | This plan, handoff 7's brief and its delivery, checked and brought in (`docs/design/handoff-7/`, ADR-021), the app's inventory rows | | The founder's approval; every frame named, every state `received 7` |
| 2 | `app/st4-payments` | **B28 and Accueil's card.** Mes paiements and its line in Moi; the payment's page in each state: being checked, confirmed (deposit or full), failed, confirmed with no place, refund due, in progress, confirmed, to be verified, reversed; offline; not found | Contract part 1: the buyer's payments, listed, read and checked | B28's states and B04 / Paiement en attente. Tests: each state's words and no other's (T34, T41); no way to pay again (T33); the label with and without `simulated`; another buyer's payment reads as missing; the phone keeps an unsettled payment's reference and nothing else, and drops it at sign-out |
| 3 | `app/st4-payment-help` | **B30 from a payment.** The form with the payment's reference; the case with what was paid online, paid at the counter and still owed; « Suivre mon dossier » when one is open; a refund decided that waits for the shop's money (`awaiting_recovery`) | Contract part 1: a case on a payment | B30's four states. Tests: one case per payment; a refund that waits is never said to be under way |
| 4 | `app/st4-shop-money` | **M18.** The two totals and their lines, the payouts, what is blocked and why (five reasons, two of which stop everything); Ventes' line; a finance role's Accueil | Contract part 2: the shop's finances and payouts | M18's states and M04 / Finance. Tests: the app adds nothing (figures that don't add up are shown as sent); T20 for each of the five roles; a change of branch never shows the last one's money; a finance role reads why a sale is blocked but has no way into its case |
| 5 | `app/st4-payout-account` | **M18 / Compte de versement.** Its state; the owner's change with the SMS code | Contract part 2: the payout account | Its states: none yet, being checked (payouts wait), checked, refused; the code's waits. Tests: only the owner changes it; the number is never shown again whole |
| 6a | `app/st4-shop-disputes` | **M19, answering.** « 1 question de Mon Bro » on Accueil; the shop's list of cases; the question, its deadline, the answer with a photo; the decision | Contract part 2: a shop's cases, and their count for Accueil | M19 / Preuves and Décision, the list, an answer sent, a deadline passed. Tests: nothing of the customer's words or photos in any answer the app accepts; an answer sent again after a lost reply isn't sent twice (T54) |
| 6b | `app/st4-shop-cases` | **M19, asking.** A case opened from a sale, a blocked sum or a restriction; the appeal | The same | M19 / Nouveau dossier and Recours. Tests: who may open which |

Then **Gate B:** the app's pages of Stages 3 and 4 on contact sheets, their measured times, and one short try for the founder on `dev`, handed to the api lane, which assembles the report.

A way into a page that a later slice builds isn't shown before that slice: « Obtenir de l'aide » on a payment until 3, « Compte de versement » until 5, « Voir le dossier » until 6a. Slices 2 to 6 follow the api lane's order. What the founder reports on any earlier try comes first, in its own branch.

## 5. States snapshotted

At 390 points, 320 points and 200 % text, in each slice's Lab: the inventory's rows for B28, M18 and M19, with B04, B30 and M04 where they change. B28 also shows what B19 / Échoué and B19 / Débit sans place say. The families' other states get their inventory rows with the slice that builds them: no money yet, the whole shop blocked, a case answered, a deadline passed, and for each page its loading, refused, missing and offline states, built from the components already approved. About 50 states. The Lab holds 1,000 since ADR-075.

## 6. The founder's questions

None from the app. The api lane asks the six that also shape these pages, each with a default the app follows: who sends payouts (FQ124), when a shop's money becomes payable (FQ125: 48 hours after the pickup), when a refund is late (FQ126: 24 hours), who approves a correction (FQ127), what a dispute decides about money and how long the shop has to answer (FQ128: 2 days; a defective product goes back to the shop before the decision), and how the payout account changes (FQ129: the owner, with a new SMS code, then payouts wait for the partner's check and 72 hours at least).

**Words no source gives,** for the founder to see here: « Argent de la boutique », « Prêt à verser », « En cours de versement », « En attente », « Bloqué », « À rembourser aux clients », « Plans d’offre en cours », « Compte de versement », « 1 question de Mon Bro »; « Annulé par ton opérateur » for a payment the partner took back. Why a sum is blocked: « Un client a signalé un problème. », « Mon Bro vérifie cette vente avec le prestataire. », « Un remboursement n’est pas encore terminé sur cette vente. », « Les versements attendent que votre compte de versement soit prêt. », « Les prochains versements de cette boutique sont suspendus pour le moment. » The label on simulated money is ADR-009's: « Simulation — aucun argent réel ».

## 7. Risks

- **R1. A page that reads as real money.** The label sits on every page with an amount from the partner, and a test fails if one lacks it.
- **R2. « Fonds confirmés » read as money in hand.** The page says that the partner still holds it, and « Montant réglé » stands apart.
- **R3. A customer's complaint reaching the shop word for word.** The app's guards refuse an answer that carries more than the reason, the sale and Mon Bro's messages; the privacy review of slice 6 checks each field.
- **R4. States that only a script can produce.** Late refunds, reversals and mismatches come from the simulated partner; without the api lane's sample orders, `dev` shows nothing here. The Lab covers every state; the founder's try waits for the script.
- **R5. A dispute lost after the payout** (spec §17). The buyer's case says that the refund waits, the shop's says what it owes; how the money is recovered waits for FQ128 and the partner's terms.
- **R6. Stage 6 changes these pages.** The payment's page is the one a checkout will come back to, so it's built once, with room for « Prix final » and the way to the pickup.

## 8. The other lanes

- **api:** spec §15 to §17 and §27 in `docs/plans/stage-4-api.md`. It answered the app's needs on 25 December (03:51 to 04:05 UTC): two contract parts, the buyer's payments, refunds and cases first, then the shop's finances and cases; the closed states of a payment (`pending`, `to_verify`, `confirmed`, `failed`, `reversed`), a refund (`due`, `in_progress`, `confirmed`, `to_verify`, `cancelled` when the partner took the payment back first) and a payout (`preparing`, `sent`, `paid`, `to_verify`, `refused`); a blocked sum's five reasons; the product and the branch from a sample order, with no purchase before Stage 6; owner and manager for a case on a sale or a restriction, owner and finance for one on a payout; the shop never reads the buyer's words or photos; a payment the partner took back leaves the shop's total and reaches it as a case. The first total is the shop's own share still at the partner: the sums under it add up to it, and a payout on its way counts there until the partner confirms it. Sample orders come from an operations script on `dev`, with the founder's yes each time.
- **web:** Studio's side of the same facts: payment lookup (S09), late refunds (S10), payouts (S11), the statement (S12) and disputes (S07), where Mon Bro writes the question a shop answers in M19. Studio needs no frame (ADR-066), and the public pages get nothing new.

## 9. Design handoff 7

`docs/design/handoff-7/brief.md`: 12 frames in one block, 7 for buyers and 5 for Espace Pro. The other states are built from these pages and the components. The founder attached the export at 04:21 UTC on 25 December 2026, before anything was built, so each page is built from its frame the first time. `docs/design/handoff-7/check.md` has the check (every frame, word and amount asked for is there) and nine small differences for the build.

## 10. What's needed from the founder

1. The approval of this plan, with its defaults or other answers.
2. Done on 25 December 2026: handoff 7 pasted into Claude Design, its export attached in the app thread.
3. Later, on `dev`: a yes to the script that makes sample orders for their test account.

## 11. Review

One fresh subagent read the first draft of this plan and of the brief against the specifications on 25 December 2026 (03:55 to 03:58 UTC): 6 must-fix, 9 should-fix, 6 small, all fixed or answered.
- **In the plan:** nothing was kept on the phone, though the reference of a payment being checked must survive a restart (T52); a shop had two days to answer a question that nothing on its Accueil announced; « Vos autres ventes sont versées normalement » was false when the whole shop is blocked; the cases' slice was too large; four requirements of spec §16, §17 and §20 were neither built nor left out aloud.
- **In the brief:** « Versé » described money that isn't paid yet; two amounts owed to customers didn't match the story; one amount appeared twice on the shop's page, which the api lane's contract now avoids; the refund's confirmation had no frame; one frame lacked the simulation's label.
