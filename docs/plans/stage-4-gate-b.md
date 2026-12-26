# Gate B: the money played from end to end, and the report

`api/st4-gate-b`, after `api/st4-money-health`; `docs/plans/stage-4-api.md` section 5, row 11. No migration, no route, no change to the contract. Its sources: `docs/MILESTONES.md` ("Gate B" and "Joint gates"), `docs/plans/stage-3.md` section 4, `docs/plans/stage-4.md` section 5; F03, F04, F10, F12 to F14, F16, UX10; T34, T39 to T44.

Every check of Gate B already has its own tests. What none of them shows is all of it in one set of books, one thing after another, as a real week would be. This slice plays that week, gives `dev` what it lacks to play it too, and puts the three lanes' parts in one report.

## 1. The week (`tests/src/money/gate-b.test.ts`)

One shop and five buyers, on the server's own routes and worker, with the simulated partner. In turn:

1. a debit with no answer for ten minutes, « À vérifier ». The partner's message of it is lost, and asking again about the same payment finds it;
2. that message at last, then three times more, twice under one number: one debit, one entry;
3. a final price below what was paid: the rest goes back. Its instruction is lost on its way, and the same one leaves again: one refund;
4. the shop can't supply: what's left goes back too. The partner doesn't answer, « Vérifier » is pressed twice (UX10), and one refund was sent;
5. four more sales, handed over: one goes well, the partner's statement has another sum for the second, the third buyer says the product is faulty, and the partner takes the fourth's payment back;
6. once FQ125's 48 hours are over, the shop is paid the first alone, and each of the three others says why it's held;
7. two people settle the difference, the dispute is decided for the shop, and two people settle that the shop bears the payment taken back;
8. 48 hours after the decision, the two sales freed are paid out. Our journal has nothing left at the partner, and nobody is owed anything. The partner's own statement ends 1 000 lower: the first day's wrong sum, settled, which it has yet to correct.

After each step, the whole journal is read again on its own (`wrongInTheBooks`), and the sum of each account is the one written in the test. `GATE_B_OUT=<file>` writes the steps as a table, which the report shows as they came.

## 2. What the script `money` gains

`misstate; payment=…; amount=…`: the partner's statement of that payment's day will have another sum for it. Without it, `dev` can't show a difference that blocks a payout (F13). It's refused once that day is over, since its statement may have come; for the sum the partner did take; twice for one payment; and for one the partner doesn't know.

## 3. On `dev`, with the founder's yes

It makes made-up payments in `dev`'s books, which nothing deletes afterwards, and moves `dev`'s clock, which never goes back. So it waits for the founder's own yes, asked once, on a card that lists every run (`docs/plans/stage-4.md` section 6, row 5). Nothing beyond that list is played on it.

**A short week, in two sittings of about ten minutes, with one move of the clock between them.** Everything is played by the scripts, at a sample shop, for the first test number; the founder only looks, and reports one purchase from the app:

| Run | What it makes | What the founder sees |
|---|---|---|
| The sample prices again (`ops seed`, as on 24 December) | Prices of the day, confirmed now | Day 1: B10, B11. Day 2: they have left, and « Demander le prix » is there (A06; UX03) |
| `open`, `pay; outcome=late_success` | A payment the partner answers an hour later | B28: it's being checked, then confirmed (F04) |
| `open`, `pay; outcome=message_twice; refund=never_received`, `price` lower | One debit told twice; a part given back, its instruction lost, then sent again, the same one | B28, S09, S10: one payment, one refund (F12, F16) |
| `open`, `pay; refund=two_days`, `end; because=not_supplied` | The whole given back, two days late | Day 2, S10: it's late; « Vérifier », twice, sends nothing (UX10) |
| `open`, `pay`, `price`, `hand-over`, `misstate` | The statement will have another sum | Day 2, S12: the difference; S11: that sale's money held (F13) |
| `open`, `pay`, `price`, `hand-over` | A purchase to report from the app | B30, then S07 and S11: the dispute holds that sale (F14) |
| The same, then `take-back` | A payment the partner takes back | S09, and its case in S07 |
| `ops dev-clock`, 25 hours forward | Day 2: the statement of day 1, and the prices' end | |

What this doesn't show, and the report's pictures and the week's test do: a payout sent, and what two people settle. Both need a shop whose owner is a test number (the sample shops' owners have none), a payout account waiting 72 hours, a second operator with a second factor, and a week of `dev`'s clock. The founder can ask for that longer play instead; its list would be a card of its own.

The clock's move also ends what else has a time on `dev`: requests, reservations and private answers open before it.

## 4. The report

On `evidence`, under `gates/gate-b/`: `gate-b.pdf`, in A5 pages that a phone reads, with `cover.md`, then the three parts:

- `api/api-part.md` (this lane): the week's table, each check with its tests, what the privacy test covers, `dev`, and what waits for a real partner;
- `web/web-part.md` (the web lane): Studio's money pages, read against the real server;
- `app/app-part.md` (the app lane, there since 26 December): the screens of Stages 3 and 4.

The cover says each check of `docs/MILESTONES.md`, where it's proven, and what the gate leaves open. Stage 3's checks (`docs/plans/stage-3.md` section 4) are in the api part's section 3 and the app part's section 1; Studio as redesigned is in the web part; « Simulation — aucun argent réel » (T44) is on every screen of the app's and web's parts, and the week's table says it too. Stage 2A's last evaluation is in the api part. The founder's answer goes to `docs/GATES.md`; until then nothing of Stage 6 merges.
