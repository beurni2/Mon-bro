# Stage 4, slice 9: the partner's statements, the differences, and what corrects them

The api lane's plan for slice 9 of `docs/plans/stage-4-api.md` (its section 9; the contract is `docs/plans/stage-4-contract.md` section 3). Spec §15, §16, §17, §19; ux S12; F13; T1, T7, T9, T13, T14, T24, T34, T38, T40 to T44, T54 to T56; FQ23, FQ125, FQ127; ADR-077.

## 1. Four pull requests

One would be too much for a review, so:

| # | Branch | What | Migration |
|---|---|---|---|
| 9a | `api/st4-reconciliation` | Statements fetched, compared line by line; differences found, followed, asked about, and settled by the partner's own word; the sale each one holds | 0070 |
| 9b | `api/st4-give-back` | What one person may do: give back money nobody asked for, or of another sum than asked | 0071 |
| 9c | `api/st4-corrections` | What takes two: propose a correction and have it approved by someone else, about a difference (FQ127) | 0072 |
| 9d | `api/st4-case-corrections` | The same about a payment the partner took back: who bears it | 0073 |
| 9e | `api/st4-late-evidence` | The partner's word that comes late: its statement against an earlier message about money a shop gives back; a decision that needs a payout with a difference; and what waits for its contract (`stage-4-corrections.md`, section 6) | 0074 |

Slice 10's measures need no migration. Until 9b and 9c, a difference offers no correction (`options` empty, no `give_back_xof`), so one that only a person can end stays open, and its sale stays held. That's the safe side: nothing leaves.

## 2. A statement

- **Fetched by the worker.** `statements.fetch`, one recurring job, looks every hour. For the partner this server has, it asks for each day that's over and whose statement isn't here, from the day it was first asked for a payment, or first took one, the oldest first. A day the partner doesn't have yet, or can't be reached for, or whose statement can't be read, keeps none of the others waiting: it's asked for again an hour later, and stays in `missing_days` until it comes. When many days miss, one look asks for the last 31 and for 31 of the older ones, which change every hour, as the one it starts from does (`daysToAsk`); past three questions without an answer it ends. So a partner that no longer has its old days, or never answers about some, never keeps a recent one waiting.
- **Kept whole, once.** `app.partner_statement` has its day, its two balances, its bytes and their digest, unique by partner, environment and day; `app.statement_line` has each line in its order. Both are written in one transaction and never change.
- **It must be whole.** `statementOf` says so, the same for every partner: each line is in F CFA, goes its kind's way and moved on that day, with a sum, references and words that our tables can keep, and the opening balance, plus what came in, less what went out, is the closing one. One that isn't can't be read: nothing of it is kept, and the day stays missing. The adapters' suite checks it.

## 3. Its lines and our movements

**Ours** are what we recorded on the partner's word: a debit, a payment taken back, a refund confirmed, a payout paid, a part of a debt that came back. Each has the partner's own reference, and that reference with its kind is what two sides are matched on. The shop and the sum are then compared. A movement whose lines all name another shop than ours is another one: what we recorded isn't in that statement, and what we only asked for isn't there yet. Several lines under one reference are one movement, as many times when each has the same sum, else for all that moved; what came and went back whole moved nothing.

**What a statement tells first is heard first.** A line whose movement we don't have is the partner's word like a message of its own (T34): it's kept beside the messages, says which statement it came from, and goes through the very same functions. So a payment whose message was lost is confirmed by the statement, a refund too, a debit nobody asked for is recorded as what it is, and no second way to apply evidence exists. Lines of several sums under one reference say no single movement, so they aren't heard: the partner's record is, or a person looks. A payment taken back is said with the moment we recorded its debit at.

**Then each side is looked at for its equal,** once every such line was heard, one transaction for each payment, refund, payout or debt, under the locks its own words take (ADR-077). With them, each open difference about nothing of ours is looked at again: what it's about may be here by now. One movement whose look fails keeps no other from being looked at, and the comparison is then tried again.

## 4. A difference

`app.difference`: what the partner has against what we have, for one movement; `app.statement_difference` says which statements show it, and `app.difference_event` its history, append-only.

| Found | `kind` | Ours |
|---|---|---|
| A debit nobody asked for, or a line nothing here explains (a fee, a withdrawal, a refund or a payout we never made, what a shop gave back that couldn't be counted) | `partner_only` | Nothing |
| A payment that took another sum than asked | `amount` | What was asked (`recorded` false) |
| A refund or a payout the partner made for another sum than ours | `amount` | Recorded, or only asked while it isn't settled |
| A line of another sum than the movement we recorded | `amount` | Recorded |
| A movement twice | `twice` | Recorded, once |
| A movement we recorded, on a day whose statement doesn't have it, or has it for another shop; a debit nobody asked for and what a shop gave back included | `ours_only` | Recorded |
| A refund or a payout refused, or a refund closed, that the partner has | `partner_only` | Nothing |
| A day that begins with another sum than the one before ended with, which no line says (`off_statement`; `stage-4-off-statement.md`) | `partner_only` | Nothing |

- **One function finds them,** `examine`, from what the database holds at that moment: the subject's own rows, the statement's lines, and what the partner last said of each movement. It opens what's missing, brings up to date what's open, and settles what no longer differs (`settled_by` `partner`). Doing it twice changes nothing.
- **It's called in two places:** at the end of any word applied to a payment, a refund, a payout or a debt, in that word's own transaction, so another sum than asked opens one at once, before any statement; and by the comparison of a statement. The day's statement joins the difference that's already open.
- **A statement is only answered by a statement.** What it shows ends when our side takes what the partner says, when a later statement has the line that was missing, or by what a person does (9b, 9c). The partner's own answer about that movement is asked for at once and written in the history; if it says the same as ours, the partner contradicts itself, and the difference stays. The money is on its account, whose statement says otherwise, so the shop's share waits (F13).
- **It holds one sale:** that of the payment it's about, or of its refund; for a payout the partner refused and seems to have paid, each of its sales not paid again since. `salesMoney` gives the reason `partner_difference` with the difference to follow. Once a payout has left with the share, nothing is held any more.
- **A refund waits for it too** (T39, T41). While an open difference says that the partner may hold less of a payment's money than we count (`partnerHoldsLess`: its statement lacks the payment, has it for less, or has a refund of it twice), no refund of that payment leaves: it stays `due`, « Relancer » is refused, and the refund's page names the difference (`mayLack`, read under the order's lock). A second debit's refund waits for its payment's differences too: the partner may have a single debit where we count two, under the other's reference. It leaves by itself once the difference is settled. A payment the partner has for more, or twice, holds no refund: its buyer's money is there.
- **What nobody could name becomes ours by the partner's word.** A line without our reference, under a reference it never told us, is a difference about nothing of ours. When its record or a message then names that movement for a payment, a refund or a payout, that same difference is settled (`names`, `ofNothing`).
- **Nothing here posts anything.** The journal moves by the partner's word, applied by the functions that exist, or by what 9b and 9c add.

## 5. A day, seen from both sides

- **The partner's side** is its statement: its two balances and the sums of its lines.
- **Ours** is what the journal did to `partner_clearing`. `app.account_day` closes each day once, in order, when its statement is compared, or a later one's when its own is missing; `app.account_day_entry` says which day each entry was counted on. An entry counts on the partner's own day if that day wasn't closed yet, else on the first one that isn't. So no closed day ever changes, and none is counted twice or left out, whatever commits meanwhile. The first day closed is the first whose statement is asked for, though nothing moved on it; the statement of an earlier one, asked for since a debit of that day was told late, has nothing of ours.
- **Each side's days follow each other.** Ours do by themselves. When the partner's don't, what's between the two is a difference of its own (`stage-4-off-statement.md`).
- **So do the comparisons.** A statement is compared after the earlier ones that are here: it waits ten minutes at a time, and the end of the one before wakes it. A comparison that fails is tried again as any job is, and one whose job died is made again by the worker's hourly look. Until then the statement is `checking`, and our side reads as it would close now.
- **The statement's state:** `checking` until all of it was compared; `agrees` when it showed no difference; `differs` while one it showed is open; `settled` after.

## 6. Studio

- `listStudioStatements`, `getStudioStatement`, `listStudioDifferences`, `getStudioDifference`: finance and administration, each read audited.
- `reconcileStudioDifference` asks the partner about the payment, the refund or the payout, by the function its own page uses, at most once every fifteen seconds. `can_check` is true while the difference is open and about an instruction of ours: the partner can't be asked about a movement that's none. Each question is in the history with who asked, or that it was this server, and what the partner answered; an answer that can't be read says no more than none. A question asked from Studio has the worker ask again fifteen seconds later, if it had no answer.
- `followStudioDifference` (with `If-Match`) and `addStudioDifferenceProofs` (idempotent), as a refund's and a case's.
- `StudioPayment.difference`, `StudioRefund.difference`, `StudioPayout.difference`, a hold's `followed_in`, and the overview's `differences_to_examine`.
- **Sentences of the contract change, and no shape:** what an answer that agrees with ours does (section 4), since when a day is missing, the day an entry learned late counts on, when the partner can be asked, and which difference a refund's page names. Sums of a whole day, or of one movement at the partner, may go up to 1 000 milliards F CFA (`totalXof`), as a statement's can. In one example, a difference is settled by the next day's statement.

## 7. What 9b, 9c and 9d build

Section 3 of the contract's plan says which correction is offered when, and each effect; 9b does what one person may do alone. 9c adds the journal's rules for the others in `packages/domain`, alone in their pull request if they need any (`partner_fee`, `taken_back_borne_by_shop`, `taken_back_lost`, `unexplained_owed_back` and `unexplained_matched` exist). 9d takes what `stage-4-payments.md` section 3, `stage-4-refunds.md` and `stage-4-paid-decisions.md` section 4 leave to it.

## 8. Tests first

- `tests/src/db/statements.test.ts`: what the database refuses: a statement twice for a day, one whose lines don't add up, a line or a difference changed or deleted, a day closed out of order, an entry counted twice, a difference that names nothing, or two open for one movement.
- `tests/src/money/statements.test.ts`: a day that agrees; one left out, one of another sum, one twice, a fee; a lost message told by the statement, for each kind of movement; a debit nobody asked for, before and after its statement; a payment taken back; a statement that comes late, out of order, can't be read, or doesn't add up; the worker stopped between any two lines.
- **What it holds:** that sale and no other, through the preparation and the sending of a payout; a payout refused then paid; nothing once it's settled.
- **Races:** a difference found against the payout being sent, a message against the statement's line for one movement, two comparisons.
- `tests/src/money/statement-reads.test.ts`: what Studio's seven operations answer, to whom, at which version; a question to the partner, a follow-up and a proof, each once.
- **What waits:** a refund while its payment isn't in the statement, and after a first one that may have left twice; what leaves when a later statement has it.
- `tests/src/money/statement-random.test.ts`: made-up days in which messages are lost and lines are left out or changed: each day's two sides, the sum of what's open explains the gap, and with nothing left wrong, everything agrees.
- The privacy matrix: the seven operations for every role, with differences about a payment, a debit nobody asked for, a fee, a refund and a payout, one of them settled; their references, notes and proofs planted, for finance and administration alone. A shop and a buyer read nothing new but the hold a shop already had.
