# Stage 4, api slice 4b: paid orders and the journal

`api/st4-journal`, after `api/st4-posting-rules`, whose rules it uses. Migration 0058, no route and no change to the contract. Its sources: spec §13, §16, §27; T1, T24, T32, T34 to T36, T38 to T41, T44, T59; F05, F09, F12 and F13, their money; ADR-076, ADR-077; `docs/plans/stage-4-api.md` sections 3 and 4.

## 1. What it gives

| Piece | File |
|---|---|
| The tables and what the database refuses | `db/migrations/0058_journal.sql` |
| An entry, written from the domain's rules | `services/api/src/money/journal.ts` |
| An order's life, and what the partner took for it | `services/api/src/money/paid-orders.ts` |

Nothing calls it yet, so nothing changes for a buyer or a shop. The partner's evidence reaches it in slice 5, refunds in 6, disputes in 7, payouts in 8b, statements in 9.

## 2. Three things, each its own

- **An order (`app.paid_order`)** is what a buyer pays for: one unit of a product at a branch, with the terms as accepted (T59). It's open, then successful at one final price, failed or cancelled; a successful one is handed over, or cancelled when the shop can't supply it. Each step is taken once, one version at a time, and the database refuses any other. One nobody paid in time ends as `no_place`: said on the order, or a payment that came after would still pay for it (T35).
- **A debit (`app.debit`)** is money the partner says it took, one row for each, with its own reference at the partner. The plan spoke of a debit without a table. It has one because a payment and a debit aren't one for one: a payment that failed took nothing, one can be debited twice, and the partner can show a debit nobody asked for. A refund will hang from the debit, so nothing can be given back for a payment that took nothing (T41).
- **The journal (`app.journal_entry`, `app.journal_line`)** says whose that money is.

**`paid_by` names the one debit that pays for an order.** It's set while the order is open, by a debit of the very sum asked, and never changes. Any other debit is recorded and posted all the same:

| The partner took | It becomes |
|---|---|
| The sum asked, for an open order nobody paid yet | The order's payment |
| The sum asked, for an order that's paid already or ended | Owed back whole, fees included, since it paid for nothing (T35) |
| Another sum | Unexplained, until someone looks into it (F13). The order still waits |
| A sum nobody asked for | Unexplained, with no order. No order can be paid by it later: it only ever goes back |
| Something it told us before | Nothing: it's recorded once, and the answer is `known` |
| The same reference with another sum, or for another order | Nothing: the answer is `contradicts`, and slice 5 asks the partner's record (T56) |

**What's made up says so by its environment** (T44): only money of an environment called `live` is real, whoever the partner is, so a contracted partner's test money is labelled too. Nothing made up can be written where the simulated partner's tables aren't, which is everywhere but the tests and `dev`.

## 3. What the database refuses by itself

Whatever the code does:
- **An entry that's wrong by itself:** its two sides aren't equal, or aren't what it says it moves. It's checked at the commit, so a line can't be added to an old entry either, even two that balance.
- **The same thing twice:** a second entry of a kind for one source, and a second first entry for one debit.
- **More than there is:** an entry that takes from any account more than that debit holds there. And over a debit's whole life: more ever owed back to its buyer than the partner took, whether we then gave it back or they took it back through the partner; or more ever charged to its shop than its payouts brought it (T39). The partner's own account is left out: it may take back a payment that was already given back (spec §17).
- **A gap between the partner's word and the journal:** a debit that isn't posted when it's committed, all of it and at the partner; an order paid by money that isn't posted as its payment, by another sum than the one asked that nobody matched, or by money that's owed back by itself; a debit nobody asked for posted as an order's payment.
- **Another partner's or environment's entry** than its debit's.
- **A change:** to an order's terms, a debit or the journal, by an update, a deletion or an emptied table; and a step of an order out of its turn.
- **Made-up money** where the simulated partner's tables aren't, a fee or an unexplained sum without a debit included; and real money for a made-up order.

**What it doesn't check** is which accounts each other kind of entry moves: that's the domain's to say, by `posting`, and `post` is the one way to write an entry.

**One debit's entries are written in turn.** Each takes the debit's row first, by a trigger, so the check at the second one's commit sees the first. That holds under READ COMMITTED, which is every transaction of the API's; an entry written under another isolation is refused. `seq` keeps the order they were written in, since two entries can have one time.

**Locks** (ADR-077): the order first; the debit after it, or first when it has no order; then the entry. A step is taken on the order as its lock found it: if it moved since, the step throws and nothing is kept.

**No event of its own.** An order's step is part of a command: a payment's in slice 5, the campaign's and the counter's in Stage 6. That command writes its events (T54).

**What the next slices take from here:**
- **5, payments:** the evidence's partner and environment must be the attempt's own before a debit is recorded; and a debit for an attempt that had ended `failed` is given back, even if its order still waits, as the contract says. Matching an unexplained sum to its order comes with S12, in 9.
- **7, disputes:** an order whose payment the partner took back needs an ending of its own, in a migration of that slice. Until then its price or its cancellation throws, since nothing of its payment is left: in Stage 6, one such order would stop a whole campaign's close.
- **9, statements:** the partner's fee and money out that nothing explains. A fee may name the debit it was taken on. A sum is matched to an order only when it's more than was asked, as the contract says. An entry that undoes another, when the partner's record does, will need its place in the two lifetime sums above.

## 4. Tests

- **`tests/src/money/orders.test.ts`** (43), what the server does: the spec's worked example, line for line, and the deposit beside it, whose 7 000 F at the counter are in no line; « can't supply » on each; each row of the table above; each step in each state; what two connections at once leave, the second proven to wait for the first: debits for one order, one debit told twice, a price against a cancellation and a handover against « can't supply », each both ways, refunds where fewer fit; and four at once, of a debit, a debit told again and a refund; and generated orders, each through several steps in any order.
- **`tests/src/db/journal.test.ts`** (66), what the tables refuse, each refusal beside what they take.
- **31 faults planted one at a time** in the migration (a trigger off, a lock, a check or a condition taken out): each fails a test.
- **After every test of the first file, the whole database's books are read again** (`wrongInTheBooks`, `tests/src/money/orders.ts`), by the domain's sums and the orders' terms. The next slices add to it, and compare it with the simulated partner's own books from slice 5 on.
- **The kinds and accounts** the database takes are the domain's own list, and each account grows on the side the domain says.
