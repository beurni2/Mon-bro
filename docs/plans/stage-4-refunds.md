# Stage 4, api slice 6: refunds

`api/st4-refunds`, after `api/st4-ops-ci`. Migration 0061 and five routes. The contract keeps its shape, and says some things better: a payment's `can_check` is never true when only a person can settle it (`partnerIsAskedOf` in `services/api/src/money/payments.ts`); a refund's is the one next step, never beside `can_resend`; a refund that ended may carry `mismatch`, with an example; and one that's `due` has no `sent_at`. Its sources: spec §13, §15, §16, §17, §19, §27, §30, §32; T1, T6, T7, T9, T13, T24, T34, T35, T38 to T41, T43, T44, T54 to T56, T59; F12, F16 and the refund's half of F10; UX10; FQ126; ADR-076, ADR-077; `docs/plans/stage-4-api.md` section 8; `docs/plans/stage-4-contract.md` section 1.

## 1. What it gives

| Piece | File |
|---|---|
| Refunds and their history | `db/migrations/0061_refunds.sql` |
| A refund's row, and making one | `services/api/src/money/refunds.ts` |
| What the partner's word does to it, and what a payment taken back does | `services/api/src/money/refund-word.ts` |
| Sending it, asking about it, and the worker's `refund.follow` | `services/api/src/money/refund-jobs.ts` |
| What a buyer and Studio read of it | `services/api/src/money/refund-reads.ts` |
| Studio's S10: the list, one refund, « Vérifier le statut », « Suivre », « Relancer » | `services/api/src/studio-refunds.ts` |

A payment's own answers (B28, S09) now list its refunds. `ops money` can say how the partner will answer one.

## 2. Where a refund comes from

**The journal's entry that owes a buyer something writes the refund beside it,** in the same transaction, for the same sum: `post` refuses to owe without a reason. So no franc is owed that nobody will send, and none is sent that isn't owed. At each commit that touches a refund, or what the journal owes a buyer, the database checks it: the refunds of a debit that aren't settled add up to what the journal owes for it. A worker of before this slice, still running just after the migration, can't owe a sum without its refund: its job fails and is played again by the new one.

| What happened | Reason |
|---|---|
| The final price is less than what was paid | `price_difference` |
| The order ended | `minimum_not_met`, `seller_cancelled`, `buyer_cancelled` or `not_supplied` |
| A debit with nothing to pay for: late, or a second one | `no_place` |
| A sum we didn't ask for, once looked into (slice 9) | `amount_mismatch`, `not_asked` |
| A dispute decided for the buyer (slice 7) | `dispute` |

- **A debit's refunds never pass what it captured** (T39, F12): `reserveRefund` counts them under the lock of its order, or of the debit when it has none. The return of a second debit is counted on that debit alone.
- **Nobody types a sum or starts a refund by hand** (T43).
- **Refunds owed before this slice** (made-up money on `dev`) are written by the migration, and sent.

## 3. Its life

| Stored | Read as | What it is |
|---|---|---|
| `due` | `due` | Owed, not sent |
| `submitted` | `in_progress`; `due` when the partner never had it and the worker sends it once more next, or once its shop's money is back | The partner was asked, and hasn't said how it ended |
| `confirmed` | `confirmed` | The partner's evidence says the buyer has it (T34): the journal's entry is written then, at the partner's moment |
| `exception` | `to_verify` | `refused`, `unknown_status` or `mismatch`: someone looks |
| `resolved_unpaid` | `cancelled` | It gave nothing back, and another took its place |
| `cancelled` | `cancelled` | It gave nothing back, and the partner took the payment back |

One of the last two, or a confirmed one, may carry `mismatch`: the partner's record says otherwise than how it ended. Finance sees it among those to check, and may ask the partner again; nothing else is done about it before slice 9.

**Late** (FQ126) isn't stored. Twenty-four hours after it was owed, one that's neither confirmed nor closed reads `to_verify`, `late`, by the server's clock at each read, whatever the worker did (T1, T55). A refund made again keeps the first one's hour.

## 4. Sending it

- **One instruction, under one reference of ours,** drawn before the partner is called: the operation's key (T41). The worker marks it sent, then calls, with no transaction open (T24).
- **A call without an answer is asked about,** at the pace of a payment's: never sent as another.
- **The partner says it never had it,** an hour after the call: the same instruction goes again once, under the same reference. Once the partner's record has had nothing of it for two days without a break, and its statements neither, it's closed as one that failed (`docs/plans/stage-4-never-had.md`). If it had once told us of it, nothing goes: `mismatch`, and someone looks. If something is heard of it before it goes again, its record is asked first.
- **It waits, unsent, while its payment is in doubt,** since money that may never have been taken isn't given back.
- **It waits too while more may have left that payment than we count** (T39): any refund of it carries `mismatch`, or has something heard and not settled by its record. That covers the refund it replaces, those before it, and one given back twice. And since payouts (`docs/plans/stage-4-settlements.md` section 5), while the shop may have been paid with that money by a payout the partner had refused.

**What the partner says:**

| It says | What it becomes |
|---|---|
| This refund, this sum, done | `confirmed`, whoever says so: a signed message or its record |
| Done, but another sum, currency or shop, or twice | `mismatch`. Nothing is posted by guess: the difference with the partner is slice 9's |
| Failed for good, or turned down as asked | `refused`, by its record or its answer alone. A message that says so has the record asked |
| A code nobody mapped, or an answer that can't be read | `unknown_status`, and it's asked again |
| Something else, once it's confirmed or closed | It stays what it was, with `mismatch`, once its record had two minutes to catch up; at once when its record holds a second movement besides the one that paid |
| This refund, done, after something else was said | `confirmed`, and its record is asked: a `mismatch` stays until that record agrees |

## 5. Refused: « Relancer le remboursement »

Only a refund that ended with no money moved lets finance make another (T41): the partner says that it failed for good, or never had it (`stage-4-never-had.md`). It closes this one and makes one for the same sum, under a new reference, with a reason: never two open at once. While its outcome isn't known, its payment is in doubt or was taken back, or more may have left that payment than we count, for the buyer or for the shop (section 4), « Relancer » is refused, and nothing is sent. The same press again, under its key, finds the one it made; any other finds a refund that's closed, and makes none.

## 6. A payment taken back

The partner gives the buyer all their money, so nothing more is owed (T39). A case follows what's left to bear, and ends by itself once nothing is (`stage-4-disputes.md` section 9):
- **A refund not sent, refused, or closed as one that the partner never had, is cancelled,** and what it would have given covers the taking back.
- **One on its way, one the partner says it never had that isn't closed yet, or one refused with something heard since, is followed to its end first.** Confirmed: the buyer has that sum twice, and it waits, with the payment's `taken_back`, for who bears it (slices 7 and 9). Ended without paying: it's cancelled then, and its sum covers the taking back; if nothing is left to bear, the payment's `taken_back` goes.

## 7. Who reads what

- **The buyer:** each refund of their payment, its sum, reason, state and dates, and « late ». One that another replaced isn't there. In the list, the least settled one. Never the partner's reference or its word, why it's to be checked, nor who follows it.
- **Finance and administration** (S10): all of it, each sum given and none left to subtract. Each read, question, follow-up and relaunch is in the audit trail, with its reason; a search finds a payment by its refund's references too.
- **« Vérifier le statut »** asks about this very instruction and gives its reason in the history: at most once every 15 seconds, and it sends nothing (F16, UX10). S10 offers one next step: « Relancer » when it's allowed, else this one.
- **Each question the worker asks moves a refund's version.** « Suivre », pressed on a page read before one, answers `VERSION_CONFLICT`, and the page is read again.
- **« Finances » in À traiter** counts the refunds to check.
- **No shop reads a refund.** Its sale says what's left of its share, and that a refund holds it (slice 7, 8).

## 8. Not here

- A refund that waits for a shop's money (`awaiting_recovery`), and the case or the difference about one: slices 7 and 9. Until then they're absent.
- Settling a `mismatch`: slice 9, with the partner's statement.
- Telling the buyer: its events are written; messages come with the stages that send them.

## 9. Tests

- `tests/src/money/refunds.test.ts`, on the simulated partner and a fake clock: each reason; section 13's amounts; each way the partner can answer, with the journal and the partner's own books compared at the end; each line of sections 4 to 6; F12 and F16; races on two connections.
- `tests/src/money/refund-random.test.ts`: forty runs of an honest partner that's late, silent, repeats itself or turns us down, with finance asking and making refunds again: no sum owed is ever on its way or given back twice, and in the end each was given back once. Forty more of one that also goes back on its word and takes payments back: nothing leaves once it told us of money that may have, and whatever it did is in our books or before a person.
- `tests/src/money/refund-reads.test.ts`: who reads what, in each state, against the contract; the list's order, filters and pages; the commands, twice, stale and refused.
- `tests/src/db/refunds.test.ts`: what the database refuses by itself. `tests/src/db/upgrade.test.ts`: the refunds the migration writes for what was owed before it.
- The checker that follows every money test (`tests/src/money/orders.ts`) counts what's owed without a refund, and refunds without what's owed.
- The privacy matrix and its scanner: the five routes, for every role.
