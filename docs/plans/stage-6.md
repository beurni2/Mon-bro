# Stage 6 plan: Plans d'offre → part of Gate C

Written on 26 December 2026 and kept by the api lane, as `docs/plans/stage-4.md` is. The founder, 26 December 2026, 10:04 UTC: "once stage 4 concludes, skip stage 5 and start stage 6".

**Plan first.** No build starts before its lane's plan has merged, on the founder's approval of that plan. The founder passed Gate B on 26 December 2026 at 23:24 UTC, so Stage 6 may merge.

**No real money** (T44). Everything runs with the simulated partner, on `dev`, and says so.

## 1. The three plans

| Lane | Plan | Scope |
|---|---|---|
| api | `docs/plans/stage-6-api.md` | The plan, its places, the checkout, the partner's page, the close, the pickup; Studio's reads; ADR-078, ADR-079 |
| app | `docs/plans/stage-6-app.md` | B15 to B21, B23, B24; M13 to M17; handoff 8; FQ131 to FQ139 |
| web | `docs/plans/stage-6-web.md` | W01 and its share image; S06; the plan's words in S09 to S12 |

## 2. What skipping Stage 5 changes

Stage 5 brings the store builds, the messages and the links. Until it comes:
- nobody is told of a close, a refund or a pickup outside the app; Accueil says it when it's opened;
- the partner's page opens over the app and is closed by hand;
- Expo Go shows everything, and Gate C, which is held on store builds, comes after Stage 5. Stages 6 and 7 end in tries on `dev`.

## 3. The order across lanes

The app and web lanes build on the contract's mock from the api lane's slices 2a to 2c. A flow moves to `dev` once its slice has merged and deployed; the api lane tells the coordinator each time.

| api slice | App | Web |
|---|---|---|
| 2a. Contract: the buyer, the public plan, a shop's open plans | B15 to B21, B31 | W01, W03 |
| 2b. Contract: the shop | M13 to M18, B23 | |
| 2c. Contract: Studio | | S03, S06, S09 to S12's words |
| 3, 4a to 4c. The pool, a draft's check, publishing, the end of a plan nobody joined | M13, M14, M18's line | |
| 5. The plans' reads | B15, B16, B31 | W01, its image; the shop's public page |
| 6a to 6d. Joining, the partner's page, the partner's word, leaving | B17's quote | |
| 7a to 7d. The close, the purchase, each buyer's money, what ends a purchase. Then « Paid joins » is turned on, on the founder's yes | B17 to B21, B23, B28, M15 | S09, S10 |
| 8a, 8b. The counter, a piece not supplied or not collected, savings | B24, B27, M16, M17 | |
| 9. Studio: S06, stopping new places, cancelling a plan | | S06 |
| 10. Guided terms | M13 | |
| 11. Sample buyers on `dev` | the tries | the tries |

## 4. What the founder tries on `dev`, at the end

The fan's example (spec §10, with ADR-085): 30 places, a minimum of 10, 13 500, 12 000 from 20 and 10 000 F CFA at 30, a deposit of 3 000 F CFA.

| Try | Test |
|---|---|
| Publish it from Mes produits; the stock moves, and one more unit than is free is refused | A09, P07 |
| Join from the app, pay on the simulated page; a second press and a second phone find the same payment | F01, F03 |
| Leave the page without answering; come back to « Paiement en cours de vérification » | T35, F05 |
| Watch the price step down as sample buyers join, then up when one leaves | F06, F08 |
| The close: about ten minutes at most, one final price, never changed | F07, F15 |
| A deposit leaves 7 000 F CFA at the counter; a full payment gives 3 500 back and leaves 0 | F09 |
| A plan that doesn't reach 10: everyone's money goes back | F07 |
| The shop says it can't supply one buyer | F12 |
| Studio reads the close, and can't change the price | S06 |

## 5. Freezes

None is known. The sample buyers (api slice 11) are acts of the script `money`, which the `ops` workflow offers already.

## 6. What's needed from the founder

- The three plans' approval, with their questions' defaults.
- Later, each on its own card: « Paid joins » on `dev`; the sample buyers; the evaluation of guided terms (its cost said first).

## 7. What stays outside Stage 6

Plans d'achat (Stage 7), messages and links (Stage 5), a real partner (FQ21).
