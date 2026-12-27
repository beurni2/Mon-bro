# Stage 4, api slice 8b: payouts to shops

Branch `api/st4-settlements`, migration 0066. It builds S11: what a shop can be paid, the payouts the server prepares each day, their sending by a person, and their follow-up until the partner says how they ended. Its sources: spec §12, §13, §16, §19, §27, §32; ux S11; T1, T6, T7, T9, T13, T20, T24, T32, T34, T38, T40 to T44, T54 to T56, T59; F14 and F16's payout half; FQ23, FQ124, FQ125, FQ126, FQ129; ADR-076, ADR-077; `docs/plans/stage-4-api.md` section 9; `docs/plans/stage-4-contract.md` section 3; `docs/plans/stage-4-web-payouts.md`.

The payouts are four pull requests, slices 8b to 8e, since one would be too much for a review:

| Branch | What | Migration |
|---|---|---|
| `api/st4-settlements` | This one: Studio's six operations and the worker | 0066 |
| `api/st4-shop-finances` | M18: the branch's money, its blocked sales, its payouts, and the shop's question about one | 0067 |
| `api/st4-paid-decisions`, then `api/st4-waiting-decisions` | A decision for the buyer once the payout has left: the shop owes the sum, and the refund waits for it; on its way, the decision waits for the partner's word first (FQ128; `stage-4-paid-decisions.md`) | 0068, 0069 |

## 1. What it gives

| Piece | File |
|---|---|
| FQ125's time in each order's terms; payouts, their lines, history and previews | `db/migrations/0066_payouts.sql` |
| Where each sale's money is, and everything that holds it | `services/api/src/money/shares.ts` |
| What the partner's word does to an instruction of ours, a refund or a payout | `services/api/src/money/instruction-word.ts` |
| A payout's row, the daily preparation, and the locks | `services/api/src/money/payouts.ts` |
| How a branch's sales are shared out between payouts, since `stage-4-payout-ceilings.md` | `services/api/src/money/payout-parts.ts` |
| What the partner's word does to a payout | `services/api/src/money/payout-word.ts` |
| The worker's `payouts.prepare` and `payout.follow` | `services/api/src/money/payout-jobs.ts` |
| What Studio reads of payouts and held sales | `services/api/src/money/payout-reads.ts` |
| Studio's S11 | `services/api/src/studio-payouts.ts` |

## 2. Where a sale's money is

One question, asked in SQL for one sale or for many, and never stored: a hold is true or it isn't at the moment it's read (T1, T42, T55). In this order:

| State | When |
|---|---|
| `undecided` | The order has no final price yet |
| `in_payout`, `paid` | A payout that was sent has it; and the partner said it went through |
| `none` | The partner holds nothing for the shop: given back, or taken back |
| `held` | A reason of its own: `dispute`, `payment_reversed`, `partner_difference`, `refund_open` |
| `waiting` | Not collected, or its time isn't over: 48 hours after the pickup, or after a dispute that held it was found supplied as agreed when that's later (FQ125, FQ145) |
| `held` | Its time is over, and what holds the whole shop does: `account_not_verified`, or `shop_restricted` (not approved, restricted, or, since `api/st4-shop-finances`, a branch suspended from S14) |
| `payable` | Nothing does |

- **FQ125's time is one of the order's terms,** written when it's made and kept (T59): a change of the rule never touches an order already made. The orders made before this slice get 48 hours, which they were read with.
- **Each hold has its reason, since when, and where it's followed:** the case, the refund. A difference with the partner has no page before slice 9.
- **`account_not_verified` counts from the day the account was given,** or from the day it stopped being good: its name corrected, or a payout refused because of it. With an account the partner has verified, `until` says when its 72 hours end.
- **Before the final price nothing is the shop's,** so nothing is held since before it.

## 3. What a payout is

One branch's, to its merchant's one account (FQ124). Its lines are whole sales: a share is never split.

| Stored | Read as | What it is |
|---|---|---|
| `preparing` | `preparing` | Its sales are put aside for it. **Its sum isn't stored:** it's what those of them that are payable now add up to, at each read. With none, it isn't listed and answers NOT_FOUND |
| `submitted` | `sent`; `to_verify`, `no_answer` after 24 hours | A person sent it. Its sales, their sums, its account and its total are written then, for good |
| `exception` | `to_verify`, with `unknown_status` or `mismatch` | The partner answered something a person must read |
| `confirmed` | `paid`; `to_verify` once the partner contradicts it | The partner's evidence says the account received it (T34) |
| `refused` | `refused`, with `account` or `other`; `to_verify` once the partner contradicts it | The partner said for good that it didn't go through, or never had it (`stage-4-never-had.md`). Its sales are free again |
| `dropped` | Nothing | It lost its last sale before it was sent |

**The 24 hours** are those of a refund (FQ126): the default gains the payout.

**Prepared once a day,** at 6 h in Ouagadougou, by the worker; one that was stopped does it when it's back.
- For each branch: the sales put aside that aren't payable any more go back, and the payable ones that no payout has are put in the payout that waits to be sent, or in a new one. So a branch whose payouts nobody sends for a week has one, not seven. Two hundred sales at most in each, the first collected first; and none above what the partner pays at once where the shop's account is, so a branch may have several the same morning (`stage-4-payout-ceilings.md`).
- A sale is in one payout at a time: the database refuses a second one while the first hasn't been refused.
- Preparing moves no money and promises nothing: what counts is asked again at the preview, and at the sending.

## 4. Sending (FQ124)

- **A preview,** the operator's own, for ten minutes: what each payout would pay now, sale by sale. It keeps a digest of it: the payouts, their accounts, their sales and sums.
- **The sending** locks the switches, shared, then each shop's verification, then the sales, the accounts and the payouts (ADR-077; the switches since slice 8c), reads the clock (T1), and works the same digest out again. The same: every payout leaves. Anything else, a sale held, one that became payable, another sum, another account, a payout sent meanwhile, or ten minutes over: `PREVIEW_STALE`, and nothing leaves.
- **From then on nothing holds those sales** (F14): a dispute opened a moment before the sending has the sum, one opened a moment after doesn't.
- **The worker sends the instruction,** under the payout's reference, with no transaction open (T24, T41), and names the account by the reference it was checked under. Before the first call, the journal says that each share is ready to be paid (`share_payable`).
- **A call without an answer is asked about, never sent as another.** One the partner never had is sent once more, the same, an hour later, if nothing holds it by then; and closed as refused once the partner's record has had nothing of it for two days without a break, and its statements neither (`docs/plans/stage-4-never-had.md`). « Vérifier le statut » asks at most once every 15 seconds, with a reason, and sends nothing (F16).

## 5. How it ends

As a refund's, by the same code (`docs/plans/stage-4-refunds.md` section 4): confirmed whoever says so; failed, by the partner's record alone; another sum, currency or shop, `mismatch`.

- **Paid:** the journal posts each sale's share out of the partner's account, at the partner's moment, all of them or none.
- **Refused:** its sales join the payout prepared next, if nothing holds them. From the second refusal of the same money, Studio says so while its next payout is prepared (`refused_before`; `stage-4-payout-ceilings.md`).
- **Refused because of the account:** the partner can't pay it, so it's good for nothing: it reads `refused`, every sale of the shop is held by `account_not_verified`, and the owner gives an account again, the same number or another. The contract said « until the partner checks it again »: we no longer have the number to ask with (T13), so it says this instead. Without it, the same sale would be refused every day.
- **Paid after all, once refused:** the partner's message, or its record, says so. From then on that money goes to nobody a second time: each of its sales is held by `partner_difference` at once; one already in another payout that hasn't reached the partner keeps that payout from leaving; giving it back to the buyer isn't offered, and a refund already decided doesn't leave. A signed « paid » that the record then denies stays to be checked. What's done about it is slice 9's: until then a payout kept from leaving waits whole, with its other sales, and reads `to_verify` after 24 hours, so slice 9 also gives one that never left an end. Another debit of the same order has nothing to do with it: its refund leaves.
- **Contradicted once it ended,** paid or refused, a payout reads `to_verify`, counts in « Finances » and can be asked about again: at once with the partner's record, or after 24 hours without it.
- **No fee** is taken before the partner's contract sets one (FQ21): `fees_xof` is 0.

## 6. Until `api/st4-paid-decisions` and `api/st4-waiting-decisions`

« Rendre l'argent » isn't offered for a sale whose payout has left: the preview shows the other end alone, and deciding it anyway answers STATE_CONFLICT. The database refuses it too: nothing takes a share that a payout on its way has. A payment taken back after the payout has its case, as after a pickup. Since `api/st4-paid-decisions` (0068), it's offered again once that payout is confirmed, and the shop owes what it was paid (`stage-4-paid-decisions.md`); until `api/st4-waiting-decisions`, still not while the payout is on its way or in doubt.

## 7. Who reads what

- **Finance and administration alone,** each read in the audit trail; support gets FORBIDDEN before anything is looked up (T7).
- **Never the account's number** (T13), nor the partner's messages (T56).
- **No shop reads its payouts yet:** M18's are the next branch's. Its account already reads `refused` once the partner couldn't pay it.
- **« Finances » in À traiter** counts the payouts to send and to check.

## 8. Tests first

- `tests/src/money/shares.test.ts`: each state and each reason, alone and together, its date and where it's followed; the bounds of the 48 and 72 hours, to the microsecond; an order whose terms say another time; one sale and many give the same answer.
- `tests/src/money/payouts.test.ts`, on the simulated partner and a fake clock: the daily preparation (new sales, held ones, two hundred and one, a shop with two branches); the preview, and each thing that makes it stale; each way the partner can answer; an account refused; the journal and the partner's books compared at the end.
- `tests/src/money/payout-doubts.test.ts`: a payout refused, then said to be paid, whatever the partner's record says of it: neither the next payout, sent or not, nor a refund, decided or asked for again, takes that money; what Studio reads of it, and of one paid that the partner then denies.
- Races on two connections: a dispute, a restriction, a suspension (slice 8c), a corrected name, another account, a refund's doubt and a second sending, each against a sending; two previews of one payout; the preparation against a sending; a message against a lookup; and the clock, read after each wait.
- `tests/src/money/payout-random.test.ts`: twenty runs (`PAYOUT_RUNS=1-80` plays more) of a partner that's late, silent, repeats itself, refuses and goes back on its word, with sales disputed and shops restricted meanwhile: no sale is ever on its way or paid twice, none was held when it left, and what's paid is what the partner's books say.
- `tests/src/db/payouts.test.ts`: what the database refuses by itself.
- The refunds' own tests, unchanged, over the code they now share with payouts.
- The privacy matrix and its scanner: the six operations, for every role, in each state.
