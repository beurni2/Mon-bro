# Stage 4 plan: money infrastructure, with the simulated partner → Gate B

Written on 25 December 2026 by the api thread, which keeps this index as it keeps Stage 3's, once the founder wrote "in the meantime you can start stage 4" (03:46 UTC). The scope is `docs/MILESTONES.md`, Stage 4. The exit: "Validate partner evidence for full/partial returns, uncertain debit, reversals and conditional settlement", on the simulated partner's evidence, labelled as such (T44). Each lane's slices, tests, risks and needs are in its own plan; this index holds what crosses lanes.

**Plan first.** No Stage 4 build starts before its lane's plan has merged, on the founder's approval of that plan. What remains of Stage 3 goes first where the two meet.

**No real money.** No partner is chosen, no real number is asked, and nothing here is turned on outside `dev`.

**Who edits this file:** the api thread. Each lane edits only its own plan; a change here goes through the coordinator.

## 1. The three plans

| Lane | Plan | Scope |
|---|---|---|
| api | `docs/plans/stage-4-api.md` | The partner's adapter and its simulation; paid orders and the journal; payments, refunds, disputes, payout accounts, payouts, statements; Studio's measures; ADR-076, ADR-077; the stage's questions, FQ124 to FQ129, for all lanes |
| app | `docs/plans/stage-4-app.md`, in its own pull request | Mes paiements (B28), a payment's case (B30); the shop's finances and payout account (M18), its cases (M19) |
| web | `docs/plans/stage-4-web.md`, in its own pull request | Studio's Finances: payments (S09), refunds (S10), payouts (S11), reconciliation (S12); disputes in Dossiers (S07); the money's measures |

## 2. What is built now, and what waits for Stage 6

A buyer can't pay in the app in this stage: paying belongs to Les bons plans. An `ops` script on `dev`, run with the founder's yes, makes a simulated payment for their test account at a shop they pick. Everything after it is real work: the payment's page, its refund, the dispute, the shop's sums, Studio's queues, the statement and the payout. In Stage 6 the campaign's checkout takes the script's place (ADR-076).

## 3. The order across lanes

The app and web lanes build on the contract's mock, from the api lane's three contract slices, so nothing waits for a route. A flow moves to `dev` once the api slice that serves it has merged and deployed; the api lane tells the coordinator each time.

| api slice (in order) | On `dev` it serves | App screens | Web screens |
|---|---|---|---|
| 2a. Contract, part 1 | (the mock) payments, refunds, a payment's case | B28, B30 | S09, S10 |
| 2b. Contract, part 2 | (the mock) the shop's finances, payouts, account and cases; Studio's disputes | M18, M19 | S07 |
| 2c. Contract, part 3 | (the mock) Studio's payouts, statements and measures | | S11, S12, the measures |
| 3, 4a, 4b. The partner, the rules, the journal | Nothing to see | | |
| 5a to 5d. Payments, what's read of them, then the script `money` | A simulated payment, in each of its outcomes | B28 | S09 |
| 6. Refunds | A full and a partial refund, one that times out | B28 | S10 |
| 7. Disputes and shops' cases | A dispute that holds the shop's money | B30, M19 | S07 |
| 8a, 8b. The payout account and payouts | A payout prepared, sent, confirmed or blocked | M18 | S11 |
| 9. Statements | A statement that agrees, and one that doesn't | M18's blocked sum | S12 |
| 10. The measures | The whole, watched | | The measures |

## 4. Freezes

Each CI-configuration PR goes up alone, under a freeze the coordinator declares (T58). One is known: the api lane's `api/st4-ops-ci`, which adds the script `money` to the `ops` workflow, beside slice 5.

## 5. Gate B's evidence

Gate B closes Stages 3 and 4 together. Stage 3's checks are in `docs/plans/stage-3.md` section 4; Stage 2A's evaluation is in the report too. From this stage, the founder checks on `dev`, with the dev clock:

| Check | Test | api slice | Screens |
|---|---|---|---|
| A payment confirmed; one with no answer, then recovered; the same message received twice | F03, F04 | 5 | B28, S09 |
| 15 000 F CFA paid, a final price of 10 000: 5 000 going back, then given back; then the shop can't supply, and the other 10 000 goes back: 15 000 in all | F09's prepaid half; F12 | 6 | B28, S10 |
| A refund that gets no answer, checked twice, sent once | F16; UX10 | 6 | S10 |
| A dispute holds that sale's payout, and the others go | F14 | 7, 8b | B30, M18, M19, S07, S11 |
| The partner takes back a payment it had confirmed: the shop's money is held and a case opens | F10's money half; spec §17 | 5, 7 | B28, S09, S07 |
| A statement with a wrong amount blocks that payout alone, and gets its case | F13 | 9 | S12, S11 |
| The accounts add up at every step, and agree with the partner's | spec §16 | all | S12 |
| Every screen and report says « Simulation — aucun argent réel » | T44 | all | all |

The campaign halves of F04, F12, F13, F14 and F16 come in Stage 6, as `docs/MILESTONES.md` says.

**One departure from `docs/plans/stage-3.md`:** it put A13's other half, a refund that corrects a saving once, in this stage. It moves to Stage 6: only a purchase paid through the partner can be given back through it, and Stage 6 makes the first (`docs/plans/stage-4-api.md` section 8), where `docs/MILESTONES.md` now lists it.

## 6. What's needed from the founder

| # | When | What | Lane |
|---|---|---|---|
| 1 | **Now: it takes longest** | **Look for the payment partner** (FQ21). Nothing in this stage waits for it; the pilot does. `questions-partenaire-de-paiement.docx`, given on 25 December, has 28 questions to send, first to the companies the central bank lists as licensed in Burkina Faso | the founder |
| 2 | Now | **The three plans,** each approved in its own thread. With the api lane's: ADR-076 (money hangs from a paid order, before Les bons plans exist) and ADR-077 (the order in which money's records are locked) | all |
| 3 | With this plan | **FQ124 to FQ129,** each with a default that stands until answered | all |
| 4 | When the app lane's handoff is ready | **The stage's design handoff,** pasted into Claude Design, the export attached in the app thread | app |
| 5 | Once slice 5 is on `dev`, then before Gate B | **A yes to what the script `money` plays,** with the test account and the shop to use: once for the first payment (given on 25 December), once for the whole list of Gate B (`docs/plans/stage-4-gate-b.md` section 3); and to a second made-up operator, with the finance role, who approves a correction of the accounts (FQ127) | api |
| 6 | Before any real money | **Counsel** (FQ22): refund deadlines, a buyer who never comes, who may pay; **an accountant,** for the accounts, the fees and the taxes (spec §16) | the founder |

Nothing to add in GitHub, Fly, Supabase, Expo or Cloudflare for this stage.

## 7. What stays outside Stage 4

- « Payer », places, holds, the close and its final price for a campaign: Stage 6.
- A real partner, sandbox or live: Stage 8 for its adapter, and T44's evidence before any real franc.
- Push and SMS about money: Stage 5 sends; here the lists show what's new.
- An exceptional release of money by hand (FQ23), and keeping a deposit when a buyer never comes (T43; FQ22).
