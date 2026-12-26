# Gate B: the web lane's part

`main` at `4509ed1c5` (PR #436), 26 December 2026. Written by the web lane (thread "Build Studio's money pages"). It covers `docs/MILESTONES.md`'s Stage 4 web lines: Studio's payments, refunds, payouts, statements and differences (S09 to S12), the dossiers about money (S07), and Studio as redesigned.

## In short

- **Built:** Founder Studio's money pages, S09 to S12, and S07's dossiers about a payment. Every one reads made-up money only, and says so.
- **Read against the real server:** each page was opened on one machine with the server's own code, its worker and its simulated partner, the same code `dev` runs, with about eighty made-up payments. What that found wrong in Studio is corrected.
- **The money rules hold** in what Studio shows and sends, each with the test that proves it (section 2).
- **The tests pass** on `main` at `4509ed1c5`: Studio's 1,578 unit tests and 955 browser tests, the site's 66 and 21 (section 4).
- **On `dev`:** each of Studio's 85 pages, asked without signing in, sends the visitor to sign-in (section 5).
- **Yours:** the walk on `dev`, signed in with your phone (section 6).

## 1. What was built, and where to see it

| Page | What it does | Pull requests |
|---|---|---|
| Finances / Paiements (S09) | Payments to check with why and who acts; one payment found by a whole reference; what's asked, received, given back and owed; what happened; « Vérifier le statut » | #375, #401 |
| Finances / Remboursements (S10) | To check, to give back, given back; one refund; « Vérifier », « Suivre », « Relancer » when the first is refused for certain | #378, #404 |
| Finances / Versements (S11) | What's ready to send, what's held and why, what left; a check, then the sending | #388, #416, #419 |
| Finances / Relevés, Différences (S12) | The partner's daily statement, the differences with ours, a correction by two people | #390, #393, #425, #428, #431 |
| Assistance / Dossiers (S07) | A dossier about a payment, decided with what it changes for the buyer and the shop; finance works those about money | #382, #386, #387, #402, #407, #409, #433 |
| All of them | What waits at the partner, how many and since when, in one line where someone acts on it | #398, #436 |
| Studio as redesigned (ADR-066, ADR-073) | Six areas in one menu; one list, then one page per record; each decision on its own page, checked before it's sent; plain words instead of internal terms. The money pages are built in it | #293 to #336, #353; `shots/01-a-traiter`, `shots/15-catalogue`; the specification's 24 scenarios, each with its test, in `docs/plans/studio-redesign.md` section 7 (its 17, refunds, is `e2e/refunds.spec.ts` now; an import, a campaign's close and the buyer's own flow aren't built) |

## 2. What the rules ask, and what proves it

| Rule | How Studio keeps it | What proves it (`apps/studio`) |
|---|---|---|
| T34, only the partner's word confirms | « Confirmé », « Remboursé » and « Réglé » are said of what the partner confirmed, or of what two people settled with its written answer; what Mon Bro asked is said to be asked | `src/payments.test.ts` « say « confirmé » of a payment and « remboursé » of a refund the partner confirmed, and of no other »; `src/refunds.test.ts` and `src/payouts.test.ts`, the same for theirs; `e2e/payouts.spec.ts` « no answer from the partner, asked again with a reason, and « Réglé » on its word alone » |
| T41, no refund twice | « Vérifier le statut » only asks; « Relancer » is there only when the server allows it, under one key | `src/refund-steps.test.ts` « sends the same key again after a lost answer, and never a second refund under another »; `src/refunds.test.ts` « never offers another while the partner can still be asked about this one »; `e2e/refunds.spec.ts` « Relancer: refused by the partner, another shown for a check, then made once though its answer was lost » |
| T38, each sum is the server's | No page adds, subtracts or sends a sum | `src/payments.test.ts`, `src/refunds.test.ts`, `src/payouts.test.ts` « keeps each sum as the API gives it, and works none out »; `src/statements.test.ts` « has both sides as the API gave them »; `src/corrections.test.ts` « says every sum of the contract's examples, each the server's own » |
| T42, T43, held money stays held | No button frees it; each reason says where it's settled; a correction names no sum, account or order | `e2e/payouts.spec.ts` « Argent bloqué: every reason with where it's settled, and nothing that releases it »; `src/corrections.test.ts` « says what happened and why, and never a sum, an account or an order » |
| FQ127, two people | Whoever proposed a correction can only take it back; nobody approves while the partner has to answer first | `e2e/corrections.spec.ts` « whoever proposed it can only take it back », « nobody approves it while the partner has to answer about something else first »; `src/operators.test.ts` « says that one person proposed and decided a change, without saying who » |
| T40, nothing is overwritten | A correction stands under the sums of the day, which stay as they were | `e2e/statements.spec.ts` « a correction proposed, refused, out of date or approved, under the sums it never changes » |
| T54, each send happens once | One key per send, the same after a cut, and the words kept while it's in doubt | `e2e/resend.spec.ts` « sent again after a cut, it's the same command, once », for every form; `e2e/proofs.spec.ts` « while it's in doubt only the same send is left, so it's never joined twice » |
| T6, T7, who opens what | Finances is finance's and administration's; support reads dossiers without corrections or files; what's missing and what's refused say no more | `e2e/payments.spec.ts` « S09 is finance's and admin's »; `e2e/refunds.spec.ts`, `e2e/payouts.spec.ts`, `e2e/statements.spec.ts`, the same for theirs; `src/areas.test.ts` « lead each role only to pages it can read »; `e2e/corrections.spec.ts` « no such page for support » |
| T9, T13, nothing private reaches the browser | Each answer is picked on Studio's server: no partner's raw message, no account number beyond two digits, no operator's id | `src/case-money.test.ts` « keeps nothing it doesn't show (T9): neither the partner's reference, nor an id, nor a planted field »; `src/payouts.test.ts` « keeps the shop, its account without its number, the sum and what's wrong, and nothing else »; every browser run ends with `e2e/operator-ids-check.ts`, which fails on an answer holding an operator's id |
| T44, simulated money says so | « Simulation — aucun argent réel » on every page and queue about money, until the server says it isn't | `src/money-health.test.ts` « says that the money is simulated where it says that something waits, and only there »; `src/case-money.test.ts` « says that a shop's own case is simulated »; `e2e/waiting.spec.ts` « the money said to wait is simulated, even over an empty list »; `e2e/payments.spec.ts` « just started with real money: nothing wrong and no simulation » |
| T1, the server's clock | A decision's sums hold ten minutes, a payout's preview its own time, counted from the server's clock | `e2e/cases-decide.spec.ts` « ten minutes on the API's clock, then the sums are asked again and the words stay »; `e2e/payouts.spec.ts` « something moved, or time ran out: nothing leaves, and the sums are read again » |

## 3. Read against the real server

| Scenario (plan section 7) | Server part | Read |
|---|---|---|
| A debit | on main (`6ac138654`) | yes, 25 Dec |
| One without an answer, then found | on main | yes: `scenes/1-…`, `2-…`, `5-…` |
| The same message twice | on main | yes: `scenes/4-…`; counted once, one « Message du partenaire » |
| Also: refused, another sum, a debit nobody asked for, two debits, an answer nobody mapped, two answers that disagree, taken back | on main | yes |
| A partial refund, then a full one, one of them without an answer, then settled under the same instruction | on main, PR #403 (`7608717ff`) | yes, 25 Dec: `scenes/6-…` and `7-…` (20 000 F CFA of 150 000, the final price being lower), `8-…` (the whole 150 000, no answer), `12-…` (the same one, one instruction, confirmed 16 minutes later) |
| Also: a refund refused, then made again; another sum than asked; an answer nobody mapped; no confirmation after 24 hours; its payment taken back; refunds owed before the slice | the same | yes: `scenes/9-…`, `10-…`, `11-…` |
| A dispute that holds the shop's money | on main, PR #406 (`eef214bab`) | yes, 25 Dec: eight dossiers, two on one payment; `scenes/13-…` |
| Decided each way, both appeals and their answers | on main, PR #408 (`f32b3d38f`) | yes, 25 Dec: `scenes/15-…` to `18-…`; the refunds sent to their end |
| A payment taken back, proofs | on main, PR #410 (`bbe82d9d4`) | yes, 25 Dec: `scenes/19-…` (its page), `20-…` (its dossier, going on, a photo and a PDF attached), `21-…` (one that closed by itself); before the price, after it, after the handover, beside a report, a second debit; support gets no file |
| The shop's payout account and its owner's name | on main, PR #413 (`e46e33780`) | yes, 25 Dec: `scenes/22-…` (the name written down, corrected, put back), `23-…` (a sale's money held for lack of an account); held for the 72 hours after the partner's check, ready after them, held again when the owner's name is corrected. The account's row was written by hand |
| A payout: prepared at 6 h, read again before it's sent, sent, settled; refused for the shop's account; another sum; an answer nobody mapped; no final word in 24 hours; paid then denied, refused then said to be paid; a sending stopped by a new dispute | on main, PR #415 (`1597dc707`) | yes, 26 Dec: `scenes/24-…` (to send), `25-…` (who gets how much), `26-…` (settled), `27-…` (refused for the account), `28-…` (two answers), `29-…` (not understood), `30-…` and `31-…` (money held, every shop and one) |
| A shop's question about a payout (F13, FQ71): one received, one to verify, one refused then said to be paid; taken, answered, closed; the payout's page names it | on main, PR #418 (`2f5ea8727`) | yes, 26 Dec: `scenes/32-…` (the question, answered), `33-…` (the payout that names it) |
| A shop suspended, its five functions switched off: its money held from the last one, freed when one comes back (T42) | on main, PR #418 (`2f5ea8727`), and Studio's PR #419 | yes, 26 Dec: `scenes/34-…` (the switch says it before), `35-…` (the held sale and why) |
| Decided for the buyer after the shop was paid (FQ128, T38, T41): the shop owes, its own dossier follows it, a part comes back, then all of it, the refund leaves and is confirmed, the dossier closes by itself; the shop contests, and is answered; a repayment too large isn't counted | on main, PR #420 (`e1809c3d0`), and Studio's PR #422 | yes, 26 Dec: `scenes/36-…` (the decision before it's made), `37-…` (what the shop still has to give back), `38-…` (the refund that waits) |
| Decided for the buyer while nobody knows whether the shop was paid (ADR-077, T34, T41): recorded, read by neither side, then applied by itself, once with the shop owing (the payout arrived), once with the sum taken out at the partner (it was refused) | on main, PR #423 (`22bb8ec28`), and Studio's PR #422 | yes, 26 Dec: `scenes/39-…` (« Décider » says both ends), `40-…` (the decision that waits), `41-…` (applied, the payout refused), `42-…` (« Décider » once the shop was paid) |
| A statement with a wrong amount that blocks a payout (F13, T40, T42): 126 000 F with us, 125 000 at the partner; the day, its difference, the shop’s share held and no other’s; asked, followed, a proof. Also every other kind: missing on one side, a fee, a withdrawal, a shop’s repayment; one settled by a later statement, then the refund that waited for it left by itself | on main, PR #426 (`8b7388d7a`), and Studio's PR #425 | yes, 26 Dec: `scenes/43-…` (the day), `44-…` (its difference), `45-…` (the money held), `46-…`, `47-…` (the lists), `48-…` (a refund that waits), `49-…` (settled) |
| Money nobody asked for, or of another sum than asked, given back (F13, T35, T39): the whole debit, once, by one person with a reason; two people at the same moment, the second is told that nothing was recorded; the refund confirmed, the next day's statement agrees, and the buyer of the other sum pays again | on main, PR #427 (`015dd8030`), and Studio's PR #428 | yes, 26 Dec: `scenes/50-…` (what goes back), `51-…` (settled) |
| A difference settled by two people (F13, FQ127, T34, T40): a fee, a loss, our side kept, a payment counted for its order with the rest given back; refused, taken back, approved by two people at the same moment (the second is told that nothing was recorded), no longer good while the partner is asked, then good again; a refund that waited, confirmed; the next day's statement with the corrections in it | on main, PR #429 (`b18f5f8a4`), and Studio's PR #431 | yes, 26 Dec: `scenes/52-…` (what can be chosen), `53-…` (what the second person reads), `54-…` (settled), `55-…` (the day's statement), `56-…` (the refund it confirmed) |
| Who pays a payment the partner took back, settled by two people (FQ127, T38, T40, T43): nothing to decide before a statement has it; the shop's part, never more than it had, then the rest by Mon Bro; contested meanwhile; a second debit no shop had; the whole of it for Mon Bro; a shop already paid, which then owes; a payout or a refund that comes first; two that ended by themselves; nobody approves while the partner is asked again; support sees no choice | on main, PR #432 (`d02dfab1f`), and Studio's PR #433 | yes, 26 Dec: `scenes/57-…` (what's left, and who pays it), `58-…` (a payout to check first), `59-…` (to approve, by somebody else), `60-…` (shared between the shop and Mon Bro), `61-…` (the same, contested) |
| What waits at the partner: how many payments, refunds and payouts, the oldest and the way to it, a message not handled yet, the purchases whose money is held; the counts agree with the lists' own rows, the refunds that wait for a shop's money set apart; support is refused | on main, PR #435 (`d9a6aa465`), and Studio's PR #436 | yes, 26 Dec: `scenes/3-…`, `9-…`, `24-…`. One sentence was false beside two refunds that wait for a shop's money, and is corrected |

Each scene was looked at in four widths: 1280, 390, 320, and 390 with text at 200 %. None is wider than its screen. `scenes/` holds the phone's.

## 4. Tests on `main` at `4509ed1c5`

`ci` [52012426165](https://github.com/beurni2/Mon-bro/actions/runs/52012426165) on `4509ed1c5`, green the first time:

- **Studio:** 1,578 unit tests, and 955 browser tests against the contract's examples, after a production build. They check their pages with axe (WCAG 2.2 A and AA) in 612 places, and every form is sent again after a cut.
- **The site:** 66 unit tests and 21 browser tests.
- **`deploy-dev`** [52012426155](https://github.com/beurni2/Mon-bro/actions/runs/52012426155): `dev` runs this commit.

## 5. On `dev`

Asked from this session at 21:56 UTC on 26 December 2026, once `4509ed1c5` was on `dev`, with [`scripts/dev-probe.sh`](scripts/dev-probe.sh); its output is [`logs/dev-probe.txt`](logs/dev-probe.txt). It writes nothing and signs in to nothing.

- **Without a session:** each of Studio's 85 other pages, ids replaced by a made-up one, answers 303 to `/connexion`, whatever the id; `/connexion` answers 200.
- **Headers:** a CSP with a nonce of its own for each request, `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow`, no frame, HSTS.
- **What `dev` holds of money:** one made-up payment before the short week, `QKZ5-C4GT`, 146 500 F CFA at Boutique Awa; since then, the six of section 6 too.

## 6. Your walk on `dev`

The short week of `docs/plans/stage-4-gate-b.md`, section 3. Day 1 was played on 26 December 2026, from 22:16 to 22:24 UTC, all of it at Boutique Awa (Pissy) for your first test number. Day 2 was played the same evening: at 23:13 UTC `dev`'s clock went 25 hours forward, and it read 28 December, 00:25. Open https://monbro-studio-dev.fly.dev and sign in with your phone. Everything says « Simulation — aucun argent réel ».

| What was played | Payment | Achat | Sum |
|---|---|---|---|
| The partner answers an hour late | `5ZUM-GETB` | `RPT2-V537` | 14 500 F CFA |
| One debit told twice; 15 000 F CFA given back, its instruction lost, then sent again | `2MCQ-EYM3`, refund `G8CC-5W4K` | `W6D2-47HR` | 140 000 F CFA |
| All of it given back, two days late | `JBAU-2UYG`, refund `65EG-WNBW` | `X6DX-YXP4` | 72 000 F CFA |
| The partner's statement has 180 000 F CFA for it | `2SWJ-5YEN` | `LARX-92CW` | 185 000 F CFA |
| The purchase you report from the app | `XHY8-67HN` | `CUNE-7YM9` | 45 000 F CFA |
| Taken back by the partner | `ADW4-NPL8` | `KFRS-9JWD` | 23 000 F CFA |

Paiements lists only what needs checking. To open any other, paste its reference in « Référence » and press « Rechercher ».

**Day 1**

1. **Finances, Paiements.** One line says that a payment has no final result yet, with « Voir ce paiement »: it's `5ZUM-GETB`. About an hour after it was made, it reads « Confirmé ». `ADW4-NPL8` is in the list, « Repris par le partenaire ».
2. **Finances, Remboursements.** `G8CC-5W4K`, in « En cours » or « Terminés »: one refund of 15 000 F CFA, though it had to be sent twice. `65EG-WNBW` is in « En cours ».

**Day 2,** now that `dev`'s clock has moved

3. **Remboursements, « À vérifier ».** `65EG-WNBW` has no confirmation after 24 hours. Open it, give a reason and press « Vérifier le statut », twice if you like: Studio only asks the partner, and no second refund leaves.
4. **Relevés.** Open the one of 26 December. Its one difference, about `2SWJ-5YEN`, shows 185 000 F CFA with us and 180 000 at the partner, with « Corriger nos comptes ». You can propose a correction; a second person has to approve it, so it stops there.
5. **Versements, « Voir l'argent bloqué ou en attente ».** The shop's money for `LARX-92CW` is held, with « Ouvrir la différence » and no button to free it. `CUNE-7YM9`, the purchase you reported, is held too, with « Ouvrir le dossier ».
6. **Assistance, Dossiers.** Your report, with the money it's about; and « Argent à récupérer » for `ADW4-NPL8`. « Décider qui paie » is there once the partner's statement has it: the shop or Mon Bro. Here too a second person approves.

## 7. What this part doesn't show

- Real money (T44): the partner is simulated.
- Studio signed in on `dev`: its sign-in needs your phone, so that reading is yours.

## Files

- `web-part.md`: this part.
- `shots/`: fifteen pages as a phone shows them, taken on one machine with the server's own code and made-up money, but `01` and `15`, which come from the browser tests' samples: `01` À traiter for finance, `02` and `03` payments, `04` to `06` refunds (`05` and `06` are the same one, before and after the partner's answer), `07` to `09` payouts and money held, `10` to `12` a statement, its difference and a correction that a second person reads, `13` and `14` two dossiers to decide, `15` the catalogue in the redesigned Studio. 
- `scenes/`: the sixty scenes section 3 names, whole pages at 390.
- `scripts/dev-probe.sh` and `logs/dev-probe.txt`: section 5's probe and what it printed.
