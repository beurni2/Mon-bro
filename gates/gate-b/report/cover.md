# Gate B: prices that tell the truth, and money that adds up

**Stage 3** (Le Prix du Jour, alerts, favourites and savings) and **Stage 4** (the money, with a simulated payment partner): the spec's milestones 2 and 3. Stage 2A's evaluation, AI guidance and voice, is in it too.

Every franc in this report is made up. **Simulation: aucun argent réel.**

## What I need from you

1. **Your answer:** "Gate B passed", or what has to change first.
2. **To see it again:** the walk on `dev`, below. Both days are played, and you have seen them.

## In short

- **A price is shown for exactly 24 hours,** then « Demander le prix » takes its place. A private answer never becomes a public price.
- **The money adds up.** One made-up week of five buyers and a shop was played from end to end. After each of its 15 steps the accounts were read again: they balanced each time, to the franc.
- **Nothing is ever sent twice.** A refund or a payout without an answer is asked about, under the same instruction, until its outcome is known.
- **Only the partner's word confirms money.** A message, its record or its daily statement; never a screen, a redirect or a time-out.
- **What disagrees is held, and a person looks.** A wrong statement or a dispute holds that sale's money alone; the shop's other sales are paid.
- **Two people settle a difference.** Whoever proposes can't approve.
- **Nothing private leaks** from any route of these stages.

<div style="break-before: page"></div>

## The checks

| Check | How it's proven | Where you see it |
|---|---|---|
| A price leaves at 24 hours, « Demander le prix » takes its place (A06; UX03) | api part, section 3; app part, section 1 | App: a product's prices (B11) |
| A private answer beside a public price, each labelled (A07) | api part, section 3; app part, section 1 | App: « Demander le prix » (B12) |
| A debit; a time-out and its recovery | The week, steps 1 and 2 | App: « Mes paiements »; Studio: Paiements |
| A duplicate message from the partner | The week, step 3 | Studio: Paiements |
| A partial and a full refund, one timing out and sent again as the same instruction | The week, steps 4 to 7 | App: « Mes paiements »; Studio: Remboursements |
| A statement with a mismatch that blocks a payout (F13) | The week, steps 10 to 12 | Studio: Relevés, Versements |
| A dispute that holds a settlement (F14) | The week, steps 9 to 12 | App: « Assistance »; Studio: Dossiers, Versements |
| The journal balanced at every step | The week, every step | The table in the api part, section 1 |
| S10's refund investigation (UX10) | The week, step 7; web part, section 3 | Studio: Remboursements |
| Every screen and report marked as synthetic | app part, section 2; web part | Everywhere there's an amount |

## The walk on `dev`

You did it on 26 December 2026. Everything is still there, at the sample shop Boutique Awa (Pissy), for your first test number:

- **In the app:** « Mes paiements » has the six purchases, and Le Prix du Jour asks shops again since the prices left.
- **In Studio:** the refund 65EG-WNBW, two days late; the difference about 2SWJ-5YEN; the two sales whose money is held; your report and the money to recover, in Dossiers. The web part's section 6 has each step.

« all good », your answer at 23:19 UTC to day 2's six steps, in the app and in Studio.

<div style="break-before: page"></div>

## What Gate B leaves open

- **A real payment partner** (FQ21). Nothing real moves before its contract and its evidence (T44). The questions to send are in `questions-partenaire-de-paiement.docx`. It takes the longest, and the pilot waits for it.
- **Your open decisions on money,** each with a default that stands until you answer: FQ124 to FQ130 (`docs/QUESTIONS.md`).
- **Counsel and an accountant** before any real money (FQ22): refund deadlines, a buyer who never comes, fees and taxes.
- **The campaigns' half** of these money checks, places, holds, the close and its final price: Stage 6.
- **Push, links and store builds:** Stage 5, which you set aside for now. The app runs in Expo Go.
- **A load test with a large book:** Stage 8.
- **The AI's reading of sentences** hasn't reached all its targets yet (api part, section 7). They are Stage 8's release gate, and no buyer's words reach the live model before.
- **Next: Stage 6,** as you asked. Its plans can be written now; nothing of it merges before your answer.

## What this report holds

1. **These first pages.**
2. **The api lane's part:** the money week, each check with its tests, privacy, and what waits for a real partner.
3. **The web lane's part:** Studio's money pages, read against the real server.
4. **The app lane's part:** the screens of Stages 3 and 4, with pictures beside their final frames.
