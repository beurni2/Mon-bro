# Gate B: the api lane's part

`main` at `769a490`, 26 December 2026. Written by the api lane on the branch `api/st4-gate-b`. It covers the "api" lines of Stages 3 and 4 in `docs/MILESTONES.md`, and says where Stage 2A's evaluation stands.

## In short

- **The money adds up.** One made-up week was played from end to end on the server's own code: five buyers, one shop, 75 000 F CFA. After each of its 15 steps, the whole journal was read again on its own. Every entry balanced, and no sum was anywhere it shouldn't be (section 1).
- **Each money check of Gate B is one of those steps,** and each has its own tests beside it (section 2).
- **A price leaves at its 24th hour,** and « Demander le prix » is asked, answered and read in private (section 3).
- **Nothing private leaks** from any Stage 3 or Stage 4 route (section 4).
- **Every sum is made up, and says so.** The partner is simulated; the server refuses to start with it anywhere but on `dev`.
- **What only a real partner's contract can say** is written down, and waits for it (section 6).

## Words used here

- **The partner:** the mobile money company that holds the buyers' money. Here, a simulated one.
- **The journal:** our own accounts. Each movement of money is an entry with two equal sides.
- **A statement:** what the partner says, each day, that it took and gave.
- **A difference:** something the statement and our journal don't both have, or not at the same sum.
- **A payout:** what the partner sends a shop for its sales.

## 1. The money week

`tests/src/money/gate-b.test.ts` plays it on Postgres, with the server's own routes and worker, the simulated partner's own books, and a clock the test moves. After each step it checks:

- that every entry has two equal sides, and that no account holds what it can't;
- that each payment, refund, payout and shop's debt says what its entries say;
- the exact sum of each account, as below.

Simulation: aucun argent réel.

| Step | Server's time | What happened | The journal, F CFA |
|---|---|---|---|
| 1 | 01-04 08:11 | A buyer is asked for 15 000. The partner says nothing for ten minutes: « À vérifier ». | nothing |
| 2 | 01-04 09:11 | We ask it again about that same payment, and it answers that it was paid. Confirmed. | at the partner 15 000; paid, price not final 15 000 |
| 3 | 01-04 09:12 | Its message comes at last, then three times more. Still one debit, and one entry. | at the partner 15 000; paid, price not final 15 000 |
| 4 | 01-04 09:12 | The final price is 10 000: 5 000 is owed to the buyer. | at the partner 15 000; owed to buyers 5 000; the shop's share 10 000 |
| 5 | 01-04 10:12 | The refund's instruction is lost on its way. The partner says it never had it, and the same one leaves again: one refund of 5 000, confirmed. | at the partner 10 000; the shop's share 10 000 |
| 6 | 01-04 10:13 | The shop can't supply it: the other 10 000 is owed too, 15 000 in all. The partner doesn't answer. | at the partner 10 000; owed to buyers 10 000 |
| 7 | 01-04 11:14 | « Vérifier », twice: it asks about that same refund and sends none. The partner then confirms it: sent once. | nothing |
| 8 | 01-04 11:18 | Four more buyers pay 15 000 each, and have their goods. | at the partner 60 000; the shop's share 60 000 |
| 9 | 01-04 11:19 | One buyer says that it's faulty. The partner takes back the payment of another: a case opens by itself. | at the partner 45 000; the shop's share 60 000; taken back, not settled 15 000 |
| 10 | 01-05 01:30 | The partner's statement has 14 000 for the second sale: 44 000 at the day's end, against our 45 000. A difference opens. | at the partner 45 000; the shop's share 60 000; taken back, not settled 15 000 |
| 11 | 01-07 08:30 | The 48 hours after the handover are over: finance sends the shop its first sale alone, 15 000. The three others are held, each with its reason. | at the partner 30 000; the shop's share 45 000; taken back, not settled 15 000 |
| 12 | 01-07 08:30 | With the partner's written answer, one person proposes to keep our 15 000, and another approves. The dispute is decided for the shop. | at the partner 30 000; the shop's share 45 000; taken back, not settled 15 000 |
| 13 | 01-07 08:30 | Two people settle that the payment taken back is the shop's to bear: it isn't paid that sale. | at the partner 30 000; the shop's share 30 000 |
| 14 | 01-09 15:30 | 48 hours after the decision, finance sends the two sales left, 30 000. Nobody is owed anything, and our journal has nothing left at the partner. | nothing |
| 15 | 01-10 01:30 | The partner's statement of that day ends 1 000 below our journal: it's the wrong sum of the first day, settled, which the partner has yet to correct in its own books. No new difference. | nothing |


The last line's 1 000 F CFA is the wrong sum the partner's statement gave on the first day. Its written answer said that ours was right, two people settled it, and the partner's balance keeps that 1 000 until it corrects its books. A real partner would.

## 2. Each money check, and its tests

All in `tests/src/`, on real Postgres connections. `ci` on `main` at `769a490` passed them all ([run 52014577918](https://github.com/beurni2/Mon-bro/actions/runs/52014577918)).

| Check (`docs/MILESTONES.md`, `docs/plans/stage-4.md` section 5) | Its own tests |
|---|---|
| **A debit** | `money/payments.test.ts`: every way the partner can answer, each to its end |
| **A timeout and its recovery** (F04, F16) | `money/payments.test.ts`: "says it had no answer once, and goes on asking"; "asks less and less often, and never stops" |
| **A duplicate callback** (F03) | `money/payments.test.ts`: "the same message twice is one entry (F03)"; "told by two messages at once, a debit is one debit" |
| **A partial and a full refund** (F12) | `money/refunds.test.ts`: "is posted once, at the partner's own moment, however often it's said" |
| **One that times out, retried with the same instruction** (F16) | `money/refunds.test.ts`: "is written as sent before the call, and never sent as another while nobody answers"; "goes again, the same one, once the partner has had two minutes to know it and says it never did" |
| **S10's refund investigation** (UX10) | `money/refunds.test.ts`: "asks about this very instruction, at most once every fifteen seconds, and never sends one". Its page is in the web part |
| **A statement with a mismatch that blocks a payout** (F13) | `money/statements.test.ts`: "a payment it has at another sum than its messages and its record say"; "is that sale's alone, until it's settled: its payout leaves without it, and the next pays it" |
| **That difference, settled by two people** (FQ127) | `money/corrections.test.ts`, `corrections-after.test.ts`, `corrections-again.test.ts` |
| **A dispute that holds a settlement** (F14) | `support/payment-cases.test.ts`: "the shop's money a case holds"; `money/payout-races.test.ts`: "whatever would hold a sale, against a sending (F14)" |
| **A payment the partner takes back** (F10) | `money/payments.test.ts`: "takes the shop's share while nothing was handed over, and ends its order, which nobody collects any more"; `support/recovery.test.ts`; `support/case-corrections.test.ts` |
| **The journal balanced at every step** (T40) | The week above; at the end of every money test, the whole journal is read again (`money/orders.ts`, `wrongInTheBooks`); made-up weeks, histories and payouts in the six `*-random.test.ts` files |

The database itself refuses the worst of it, whatever the code does: an entry whose sides differ, a sale in two payouts, a refund above what's owed, a correction approved by the person who proposed it (`db/migrations/0058` to `0074`; `tests/src/db/`).

## 3. Prices that tell the truth

| Check | Tests |
|---|---|
| **A price confirmed leaves the comparison at exactly 24 hours** (A06; UX03) | `pro/branch-prices.test.ts`: "counts a price from the server's time for 24 hours, then asks for it again at its last amount (A06)"; `requests/daily-prices.test.ts`: "drops a price at its instant, and the count and the range with it (UX03; A06)" |
| **« Demander le prix » takes its place** | `requests/price-inquiries.test.ts`: "asks nothing where a price counts, or where no shop could answer, and writes nothing then"; "asks for 24 hours, and tells each shop once, ids alone" |
| **A private answer beside a public quote** (A07) | `requests/price-inquiries.test.ts`: "shows a private answer to its buyer alone, and never as a public price"; `pro/branch-inquiries.test.ts`: "shows one row for a pack, each buyer by when they asked, and nothing of who or where (A07, T8)" |
| **Another brand, grade or pack never joins** (CAT-07) | `requests/daily-prices.test.ts`: "compares the exact pack alone: another brand's beside it is another comparison (CAT-07)" |
| **An alert holds nothing and asks nobody** (A12) | `requests/price-alerts.test.ts`: "keeps one pack, its price and its zones for 30 days, asks no shop and holds nothing" |
| **A saving counts once** (A13's first half) | `counter/savings.test.ts` |

## 4. Nothing private leaks

- **The privacy test** calls every route, in each of its states, as each kind of caller: 293 routes in 1,845 states, as 27 kinds of caller, at least 49,815 calls. It fails on an answer that isn't the expected one, a field outside its reader's list, or a planted private value anywhere it shouldn't be, logs included. It passed in `ci` on `main` at `769a490`.
- **Who reads what of the money:**
    - a buyer reads their own payments alone, never the partner's reference nor why something is being checked;
    - a shop reads its own branch's money alone, never who bought;
    - Studio's finance and administration read payments, refunds, payouts and differences; support reads only what a case is about.
- **A payout number is stored sealed,** and shown whole to nobody but its owner as they enter it.

## 5. On `dev`

`main` at `769a490` was live there: `deploy-dev` [52014577950](https://github.com/beurni2/Mon-bro/actions/runs/52014577950) passed, its check of what a stranger can read included.

With your yes of 26 December, a short made-up week was played there, at the sample shop Boutique Awa (Pissy), for your first test number. Each run is public: [the sample prices](https://github.com/beurni2/Mon-bro/actions/runs/52016758366), [six purchases](https://github.com/beurni2/Mon-bro/actions/runs/52017299926), [what became of them](https://github.com/beurni2/Mon-bro/actions/runs/52017569951).

| Purchase | What was played | Day 1, on `dev` | Day 2 |
|---|---|---|---|
| Rice, 14 500 F CFA (payment 5ZUM-GETB) | The partner answers an hour later | Being checked | Confirmed, 14 500 taken, once |
| TCL TV, 140 000 (2MCQ-EYM3) | The partner's message comes twice; the final price is 125 000; the refund's instruction is lost | One payment; 15 000 going back (G8CC-5W4K) | Given back: one refund, confirmed once |
| Novaphone A5, 72 000 (JBAU-2UYG) | The shop can't supply it; the partner takes two days | 72 000 going back (65EG-WNBW) | Still sent, not confirmed: late, and in Studio's list to check |
| Frigelia R200, 185 000 (2SWJ-5YEN) | The partner's statement says 180 000 | Confirmed, handed over | The statement of 26 December says 180 000: a difference, and that sale's money held |
| Kora X2, 45 000 (XHY8-67HN) | You report it from the app | Confirmed, handed over | Your report holds that sale's money |
| Peanut oil, 23 000 (ADW4-NPL8) | The partner takes the payment back after the handover | Taken back, its case open | Still taken back; Studio's case says who has to give the money |

**The clock moved 25 hours** ([run](https://github.com/beurni2/Mon-bro/actions/runs/52023231245)), and the purchases were read again ([run](https://github.com/beurni2/Mon-bro/actions/runs/52023364328)). A minute before, Le Prix du Jour gave the Hisense TV two shops and a lowest price of 146 500 F CFA. A minute after, no shop and no price: « Demander le prix » takes their place. No script removed them; the hour did.

**What you saw, on 26 December:** « all good », your answer at 23:19 UTC to day 2's six steps, in the app and in Studio.

What `dev` can't show with sample shops, and the made-up week of section 1 does: a payout sent, and a difference settled by two people.

## 6. What waits for a real partner

- **No real franc moves before a contracted partner** (T44, FQ21). The 28 questions to send to candidates are in `questions-partenaire-de-paiement.docx`, given to you on 25 December.
- **Only its contract can say** whether a confirmed payment, refund or payout can still change, and until when (`docs/plans/stage-4-corrections.md` section 6). Until then, a person looks at each such case, and nothing leaves twice.
- **Its own adapter** is Stage 8's.

## 7. What this part doesn't show

- **The campaign halves** of F04, F12, F13, F14 and F16 (places, holds, the close and its final price): Stage 6. Until then the script `money` opens the made-up orders.
- **A13's other half,** a refund that corrects a saving once: Stage 6.
- **Speed with a large book:** the reads were tried on 11 303 made-up sales on one machine. Stage 8's load rehearsal measures it.
- **Stage 2A's evaluation,** which this report carries (ADR-050): the last run is of 25 December, 825 sentences and 60 recordings read by Mistral Small 3.1 on `dev`, all made up.
    - Reached: the category (98.7 %, target 97 %), and the right product among the first five (97.6 %, target 95 %).
    - Not reached: the budget (96.4 %, target 99 %), what the buyer requires (95.2 %, target 99 %), what's ambiguous (87.8 %, target 95 %), valid answers (98.4 %, target 99 %), numbers heard aloud (79.3 %, target 98 %).
    - Values made up by the model: 3 were kept without a tap, 15 waited for one. The target is none.
    - These targets are Stage 8's release gate (FQ62). No buyer's words reach that model before then.
    - Le Prix du Jour's 75 sentences: the pack among the first five for 94.1 % (target 95 %). What it got wrong is corrected in the server (`docs/plans/stage-3-price-evaluation.md` section 7; [PR #439](https://github.com/beurni2/Mon-bro/pull/439), merged on 26 December at 23:19 UTC); the 75 are read again after it, and the figures go in the api thread.
