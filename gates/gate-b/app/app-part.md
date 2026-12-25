# Gate B: the app lane's part

This part covers `main` at `edcbd43` (PR #389, merged at 12:17 UTC on 25 December 2026). The app lane wrote it in the thread "Run Stage 0 app lane". It covers the "app" lines of Stages 3 and 4 in `docs/MILESTONES.md`, and what the app gained between Gate A and Stage 3:

- **Stage 3, Le Prix du Jour.** The buyer: the packs followed (B10), a pack's prices in their zones (B11), « Demander le prix » (B12), reserving at a price (B22), alerts (B25), favourites (B26), savings (B27), and searching in their own words or aloud (B10). Espace Pro: « Confirmer mes prix » (M08) and the prices asked for (M09).
- **Stage 4, money, with the simulated partner.** The buyer: « Mes paiements » (B28) and help from a payment (B30). Espace Pro: « Argent de la boutique », « Bloqué » and « Compte de versement » (M18), and the shop's cases (M19).
- **Between them:** Stage 2A, guided composing in words or aloud (B05), M07's guided search and M06's prefilled offer, and the simpler pages you asked for on 23 December (ADR-067).

## In short

- **Built and merged:** 21 pull requests for Stages 3 and 4, from #325 (Stage 3's plan) to #389.
- **Every Gate B check the app has a part in has its screens and its tests** (section 1).
- **On the money pages, every sum is the server's,** and « Remboursé », « Paiement confirmé » or « Montant réglé » come only from the partner's evidence (section 2).
- **All of it was tested against a stand-in for the server** (a fake API that follows the contract, with clocks the tests set), and seen on Android's emulator. No app test talks to the real server or to a phone (section 8).
- **« Simulation — aucun argent réel » stands over every simulated amount,** on the word of the server alone (section 2).
- **Nothing private stays on the phone where it shouldn't** (section 3). Each write happens once (section 4).
- **The tests pass on `main` at `edcbd43`** (section 5): 4,217 app tests, the type check, the lint, the copy lint, the Expo Go check and the release check.
- **On `dev`:** the server answers every Stage 3 page; tried signed in, on a phone, they wait for your walk. The money pages wait for the server's Stage 4 slices, so they say there that they can't be shown (section 7).

## 1. The Gate B checks, screen by screen

The checks are `docs/MILESTONES.md`'s, "Gate B". The pictures are the `app` workflow's, on `main` at `edcbd43`, in section 9.

| Gate B check | The app's screens (Lab states) | The tests | PRs |
|---|---|---|---|
| A price confirmed, then leaving the comparison at exactly 24 hours, and « Demander le prix » taking its place (A06; UX03) | M08 / Confirmer mes prix; B11 / Plusieurs prix, then Aucun prix; B12 | `tests/prices.test.tsx`: "a price turns « expiré » at its last instant, the page open, whatever was read before (T1, T2)"; `tests/daily.test.tsx`: "a price leaves at its last instant with the page open, its shop out of the count and the range, and the server is read again (A06, T2)", "the phone's clock set back changes nothing: a price still leaves at its last instant (T1, T2)" and "the last price past its hour leaves « Aucun prix récent », even when the server can't be read again (T2); ten minutes on, only the server can say so"; `tests/ask.test.tsx`: "one press asks the shops of the zones shown; the same page says until when they may answer, and nothing else opens (B12 / Envoyée)" | #335, #341, #347 |
| A private answer beside a public quote, each labelled (A07) | M09 / Un client; B12 / Réponse privée, then Prix publié | `tests/ask.test.tsx`: "a public price since stands apart from the private answer, each labelled, with the way to them all in the zones asked (Gate B)"; `tests/answer.test.tsx`: "the first buyer alone is answered: the amount for them, nothing published, and the other still waits (A07, T11)" | #347, #350 |
| The simulated partner: a debit; a timeout and its recovery; a duplicate callback; a partial and a full refund, one timing out and retried with the same instruction | B28 / En attente, Vérification sans réponse, Confirmé, Remboursement partiel, Remboursement confirmé | `tests/payments.test.tsx`: "Accueil's card is there while a payment is being checked, and leaves with the partner's answer (T33, T34)"; "« Vérifier le statut »: asked once a press, nothing else sent, and the page says what came of it (T41)"; `tests/payment-words.test.ts`: "nothing is « confirmé » or « remboursé » but what the partner confirmed; « en cours », only what it has (T34, T41)". The duplicate callback and the refund retried with the same instruction happen on the server: the api lane's proof | #374 |
| A statement with a mismatch that blocks a payout (F13) | M18 / Bloqué, its second sale: « Le prestataire indique un autre montant. Mon Bro vérifie. » | `tests/money-words.test.ts`: "each sale's reason, and that the others are paid as usual (F09, T42)"; `tests/shop-money.test.tsx`: "a payout the partner hasn't confirmed never shows as paid, even answered among them (T34)". Finding the mismatch is the api lane's proof | #380 |
| A dispute that holds a settlement (F14) | M18 / Bloqué; M19 / Preuves, Décision, Recours; B30 / Paiement, dossier ouvert | `tests/shop-cases.test.tsx`: "« Bloqué »: « Voir le dossier » on a disputed sale alone, over Ventes, so Back leads to the money (F09)"; `tests/payment-help.test.tsx`: "a refund decided that waits says what it waits for: never that it's on its way, nor back (T34, T41)" | #377, #380, #385, #389 |
| Every screen marked as synthetic | B28, B30, M18 and M19, each with « Simulation — aucun argent réel » | `tests/payments.test.tsx`: "« Simulation — aucun argent réel » is the server's word, on every amount of the simulated partner's and no other (T44)"; the same in `tests/payment-help.test.tsx`, `tests/shop-money.test.tsx`, `tests/payout-account.test.tsx` and `tests/shop-cases.test.tsx` | #374 to #389 |

The journal balanced at every step is the api lane's evidence, and S10's refund investigation the web lane's.

## 2. Money: what the app says, and on whose word

- **T34, only the partner's evidence confirms money.** A payment is « confirmé » or « remboursé » only in the state the server reports from the partner; the payment's own page gives the partner's time with it. The copy lint refuses « remboursé » anywhere else. A payout without the partner's time isn't shown as paid.
- **T38, one amount, said once by the server.** On « Mes paiements » and « Argent de la boutique » no page adds or takes away: each total and what it's made of are read as sent (`src/api/payments.ts`, `src/api/shopMoney.ts`). The one sum the app works out in Stage 3 is a price times the quantity chosen, when reserving at a price: it's shown for the buyer to accept, and the server reserves only if its own total is the same (`src/daily/ReservePriceFlow.tsx`).
- **T41, « Vérifier le statut »** asks the server to look again. It sends no money and no second refund.
- **T44, simulated money says so.** The label follows each answer's own `simulated`: over simulated amounts, and away with real ones.
- **T13, the payout number.** The whole number and the code sent by SMS live in the form and leave in one request; the code's page shows the new number whole, once, to its owner; every other page shows the last two digits.

## 3. Nothing private stays on the phone where it shouldn't

- **A shop's money, its payout account and its cases are in memory only, and so are payments** (T14), but for one thing: of a payment still being checked, the phone keeps its id, its reference and whether it's a simulation, never an amount, a product or a shop. So the buyer finds it again without a connection and doesn't pay twice (T33). It goes once the partner has answered, and at sign-out. `tests/api-cache.test.ts` lists all that the phone may keep.
- **A role that loses its right loses the page and what was read** (T20): the tests of `purgeLostAccess`.
- **T8, T9.** A shop asked for a price sees how many wait, never who. A shop's case says nothing of the customer: no words, photo, name or phone. An alert's target stays with the buyer, off the phone's storage.
- **T7.** Another buyer's payment, alert, request for a price or case reads exactly like one that isn't there.
- **T66.** Le Prix du Jour's search, guidance and voice keep their own sessions; nothing of Trouve-moi ça shows there, nor the reverse.

## 4. Each write happens once (T54)

Every command that creates or decides something goes under one key until its answer is known: a price confirmed or answered, a request for a price, an alert, a favourite, a reservation at a price, a case, a shop's answer, an appeal, a new payout account. Each has a test that loses the answer and sends it again: one effect. Those that may be repeated without harm carry no key: « Vérifier le statut », a new SMS code, changing or deleting an alert, removing a favourite.

## 5. Tests and screenshots on `main` at `edcbd43`

- **[`ci` run 51783806646](https://github.com/beurni2/Mon-bro/actions/runs/51783806646)**, job "mobile": the type check; 4,217 tests passed; the bundles' export, the Expo Go check and the release check. That is its second run: the first stopped on one file, `tests/home-prices.test.tsx`, whose first test ran out of its 5 seconds, and nothing was changed in between. The likely cause is the test machine's memory (`docs/LIMITATIONS.md`, 25 December 2026); the branch `app/st4-test-memory` sets a limit.
- **[`app` run 51783806392](https://github.com/beurni2/Mon-bro/actions/runs/51783806392)**, green: 2,040 screenshots of 680 states on [`evidence`](https://github.com/beurni2/Mon-bro/tree/evidence/main/edcbd43/app), under `main/edcbd43/app/`, each at 390 points, at 320 points and with 200 % text; a contact sheet per screen family, and a picture of each state beside its final frame where one exists.
- **The design.** Of `design/reference/INVENTORY.md`'s 681 app states, 382 are built from their final frame and 213 from the brand's components, each marked so for the next handoff.

## 6. Measured times

Each page started cold, 20 times, by its own link, the caches emptied before each start, on GitHub's two emulators (the measuring branch `app/st4-speed-check`, never merged, on `main` at `edcbd43`: [run 51783851351](https://github.com/beurni2/Mon-bro/actions/runs/51783851351)). The time runs from the tap to the page painted with its content; the pages hold the Lab's fixtures, so no network time is in it, and each start opens the page's own Lab address rather than the app's icon. The target is spec §33's: a useful Home within 3 seconds for 75 starts of 100 on a 2 GB phone, on a slow network (1.5 Mbps, 250 ms). These times are the part of it that the app itself takes.

| Page | Android 12, 2 GB: half of the starts / 75 of 100 | Android 15: half / 75 of 100 |
|---|---|---|
| Accueil | 1.7 s / 1.8 s | 2.5 s / 2.8 s |
| A pack's prices | 1.2 s / 1.2 s | 1.7 s / 1.9 s |
| « Mes paiements » | 1.2 s / 1.2 s | 1.5 s / 1.6 s |
| « Confirmer mes prix », a long list | 1.1 s / 1.2 s | 1.7 s / 1.8 s |
| « Argent de la boutique » | 1.2 s / 1.3 s | 1.5 s / 1.6 s |

## 7. On `dev`

On 25 December at 19:10 UTC, asked without an account:

- **Every Stage 3 read is served.** The list of packs and a pack's prices answer; at 12:52 they passed the app's own checks (`src/api/shapes.ts`). « Confirmer mes prix », the prices asked for, « Demander le prix », alerts, favourites, savings and reservations answer 401: they're there, and ask for an account. The search in words or aloud is on; on `dev` a test stand-in reads the words, not a real AI.
- **The buyer's money reads are served:** « Mes paiements » and a payment's page since 13:47 UTC, refunds since 17:25, « Assistance » and reports about a payment since 19:07. They answer 401 without an account.
- **The shop's « Assistance » is served** since 19:07 UTC (401 too): its list, a case, Mon Bro's question and the answer.
- **« Argent de la boutique », « Bloqué » and « Compte de versement » aren't yet** (404). The page then says that it can't be shown. They come with the api lane's next Stage 4 slices, as does contesting a decision; no change of the app's is needed.
- **One made-up payment is on `dev`** since 17:55 UTC, the only one you allowed: reference QKZ5-C4GT, 146 500 F CFA paid in full for the Hisense 43 pouces Wi-Fi at Boutique Awa, no final price yet. It belongs to `dev`'s first test number.
- **What the app makes of the real server's answers.** `dev` answers that payment to its buyer alone, so its own answers can't be read here. The api lane ran the same server (`main` at `eef214bab`) on a throwaway database with the same acts, then two reports about the payment, and gave the app lane the 20 answers: not `dev`'s own. All 20 passed the app's checks, and fourteen pages drawn from them in a test read as they should: the payment, the form, the buyer's cases, the shop's « 1 question de Mon Bro », its list and its case before and after the answer. The words of each are in `logs/server-answers.txt`. They showed one thing to improve, in work: in « Mes dossiers », two cases about one payment don't say which problem is which.
- **Signed in, nothing here was tried by the app lane:** it has no phone and no account on `dev`, and that number's code is a secret that no lane holds. You can see both pages on your iPhone: sign in with that number, then Moi, « Mes paiements », and the payment. Your other tries are in section 8. Their steps are in the project's files, under `app/dev-tries/`: `prices-on-dev.md`, `ask-on-dev.md`, `reserve-price-on-dev.md`, `alerts-favourites-savings-on-dev.md`, `price-in-words-on-dev.md` and `simple-apps-on-dev.md`.
- The sample prices last until 20:05 UTC on 25 December.

## 8. What this part doesn't show

- **Your tries on a phone.** The steps above went to you as each flow reached `dev`; you said on 23 December that the walk would come later. What you find is corrected first, in its own branch.
- **The app against the real server.** Every test uses the fake API (`tests/fake-api.ts`, whose shapes `tests/api-shapes.test.ts` checks against the contract's examples). The money pages have met the real server's own code only through the answers of section 7, never on a phone.
- **An Android phone** (FQ32), **store builds, push and links** (Stage 5, set aside for now): the app runs in Expo Go.
- **Speed on a phone.** Section 6's times are an emulator's: a floor, not a 2 GB phone's (`docs/spikes/SP2.md`; FQ32).
- **The states built from components.** They wait for the next design handoff.

## 9. Pictures

Each picture shows the build on the left, on Android's emulator at 390 points, from `main` at `edcbd43`, and its final frame on the right. A difference between the two is noted on the state's row in `design/reference/INVENTORY.md`.

**B11-plusieurs-prix:** a price of the day, each shop with its hour (A06).

![B11-plusieurs-prix](beside/B11-plusieurs-prix.jpg)

**B12-reponse-privee:** a private answer (A07).

![B12-reponse-privee](beside/B12-reponse-privee.jpg)

**M08-confirmer-mes-prix:** a shop confirms its prices.

![M08-confirmer-mes-prix](beside/M08-confirmer-mes-prix.jpg)

**M09-prix-demandes:** the prices asked for.

![M09-prix-demandes](beside/M09-prix-demandes.jpg)

**B25-prix-cible-atteint:** an alert whose target is reached.

![B25-prix-cible-atteint](beside/B25-prix-cible-atteint.jpg)

**B26-enregistre:** a favourite.

![B26-enregistre](beside/B26-enregistre.jpg)

**B27-achat-termine:** a saving, after the purchase.

![B27-achat-termine](beside/B27-achat-termine.jpg)

**B28-en-attente:** a payment being checked.

![B28-en-attente](beside/B28-en-attente.jpg)

**B28-remboursement-partiel:** a part of the money on its way back.

![B28-remboursement-partiel](beside/B28-remboursement-partiel.jpg)

**B28-remboursement-confirme:** that money back.

![B28-remboursement-confirme](beside/B28-remboursement-confirme.jpg)

**M18-vue-d-ensemble:** the shop's money.

![M18-vue-d-ensemble](beside/M18-vue-d-ensemble.jpg)

**M18-bloque:** money held, and why (F13, F14).

![M18-bloque](beside/M18-bloque.jpg)

**M18-compte-de-versement:** the payout account.

![M18-compte-de-versement](beside/M18-compte-de-versement.jpg)

**M19-preuves:** Mon Bro's question to the shop.

![M19-preuves](beside/M19-preuves.jpg)

**M19-decision:** the decision.

![M19-decision](beside/M19-decision.jpg)

## Files

- `app-part.md`: this part.
- `beside/`: the pictures of section 9, copied from `main/edcbd43/app/`.
- `logs/ci-mobile-edcbd43.txt`: `ci`'s "mobile" job on `main` at `edcbd43`.
- `logs/server-answers.txt`: what the app shows for the server's own answers (section 7).
