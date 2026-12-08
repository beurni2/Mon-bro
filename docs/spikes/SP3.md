# SP3: time and money

Stage 0, slice 11, api lane, branch `api/st0-sp3` (`docs/plans/stage-0-sp3.md`). Written on 2026-12-08.

**Result: the unknowns are retired.** Every figure in F07, F09 and F12 comes out of `@monbro/domain`, and so does every boundary of the 24-hour quote, the campaign's `[open, close)` and the request's seven days. Property tests hold over random valid schedules, and a separate Python computation of the same readings agrees on every case. `dev`'s clock moved `server_time` forward on `dev`, and `prod`'s refusal of a dev clock is tested.

## What was built

- **`packages/domain/src/time/windows.ts`** (`@monbro/domain/time`): `quoteIsCurrent`, `isWithin`, `mayCancel`, `inCutoffRoster`, `requestExpiresAt`, `requestIsActive` and `campaignTimeProblems`. Instants are whole epoch microseconds (`bigint`), the time module's precision. `now` is always the server's time, passed in as a `ServerTime` (`{ epochMicroseconds }`, which the API's `ServerNow` is), so a stored instant or `Date.now()` can't stand in for it, and the arguments can't be swapped (T1). `eslint.config.js` refuses `Date.now`, `new Date`, `performance.now` and `process.hrtime` in `src/time/` and `src/money/` outside their tests.
    - A request's expiry is stored: `requestExpiresAt(from)` is seven days after its publication or its last extension (spec §4: renewable), and `requestIsActive(expiresAt, now)` reads the stored value.
    - `campaignTimeProblems` takes the verification window as an argument, in microseconds: the pickup starts no earlier than the close plus that window (spec §12, steps 3 and 4), and ends after it starts. That checks the terms when they're published. A close worker that wakes late finalizes later (T3), so Stage 6's pickup and handover check the stored close, never the time alone.
- **`packages/domain/src/money/`** (`@monbro/domain/money`):
    - `scheduleProblems`: T31's money rules, each problem a code and a sentence (`tier.price.order`, `deposit.lowest`, `model`…), so a test names the rule it expects;
    - `provisionalPrice`, `nextTier` and `closeOutcome`: the tiers and the close;
    - `upfront` and `afterSuccess`: deposit and prepayment. `afterSuccess` takes the successful close, not a bare price, and checks it is the close this schedule gives at its count, so a provisional price can't stand in for the final one (T28);
    - `refundable`, `overRecovered` and `reserveRefund`: the refund cap. A failure, a cancellation or no supply returns `refundable`'s answer: all remaining principal (T39). When the evidence shows more returned than captured, `refundable` is zero and `overRecovered` gives the excess, for the caller to open spec §17's recovery case.

  Their errors name the rule or the field, never a value, so a wrong field passed by mistake doesn't reach a log.

  Amounts are safe integers, only added, subtracted and compared (T38).
- **`packages/domain/src/independent.py`**, driven by `independent.test.ts` in `ci`'s `unit` step.

## The spec's figures, as computed

The fan (spec §10.1): 15 000 F from 1 buyer, 13 500 from 10, 12 000 from 20, 10 000 at 30; capacity 30, minimum 10; deposit 3 000 F, or full prepayment of 15 000 F.

| N at close | Outcome | Final price | Deposit: due at pickup | Prepaid: returned |
|---|---|---|---|---|
| 7 | failed | none | 3 000 F returned | 15 000 F returned |
| 10 | successful | 13 500 F | 10 500 F | 1 500 F |
| 17 | successful | 13 500 F | 10 500 F | 1 500 F |
| 19 | successful | 13 500 F | 10 500 F | 1 500 F |
| 20 | successful | 12 000 F | 9 000 F | 3 000 F |
| 24 | successful | 12 000 F | 9 000 F | 3 000 F |
| 30 | successful | 10 000 F | 7 000 F | 5 000 F |

- **F07:** these are the prices the spec gives.
- **F09:** at 30, a deposit leaves 7 000 F, and prepayment returns 5 000 F and leaves 0, at the same 10 000 F.
- **F08:** 29 at close gives 12 000 F.
- **spec §10.3:** at 17 of 30 the price is 13 500 F, and "three more unlock 12 000 F".
- **F12:** 15 000 F captured, 5 000 F in flight, and the merchant can't supply. Then 10 000 F more is due, 15 000 F in all, and one franc more is refused. Both stay reserved through every state, `exception` included, until each is confirmed, or resolved as verified never paid (`resolved_unpaid`, spec §17's resolution).
- **spec §17:** 15 000 F captured and a verified reversal of 5 000 F to the payer, with 5 000 F in flight: 5 000 F is left to refund. A reversal of the whole 15 000 F leaves nothing, and one franc is refused. A refund of 15 000 F confirmed, then a 5 000 F reversal verified after it: nothing is refundable, and 5 000 F is over-recovered.
- **Windows:**
    - a quote confirmed at 08:40 is current until 08:39:59.999999 the next day, and excluded at 08:40:00 exactly;
    - a request published on 2 December at 08:40 is active until the microsecond before 9 December at 08:40, and an extension on 8 December at 10:00 renews it to 15 December at 10:00;
    - a campaign admits at its opening instant and refuses at its close;
    - a cancellation at the cutoff is refused;
    - a hold that expires at the close is not in the cutoff roster;
    - with a ten-minute verification window, a pickup starting a microsecond before the close plus ten minutes is refused (`pickup.start`), one at ten minutes passes, and one ending as it starts is refused (`pickup.end`).

## How it was checked

- **Examples and refusals:** `money.test.ts` (19 tests) and `windows.test.ts` (10). Each T31 money rule broken alone is named by its code, including a fractional threshold, minimum, capacity or allocation, a price of 2⁵³ and an unknown payment model; each broken schedule is refused by every function that prices it (`closeOutcome`, `provisionalPrice`, `nextTier`, `maximumPrice`, `upfront`, `afterSuccess`). So are a count outside 0 to the capacity, a close that isn't the schedule's, an amount that isn't a whole franc (on a new refund and on one already held), an unknown refund state, and a `now` that isn't a `ServerTime`.
- **Properties** (fast-check 4.11.0, 100 runs each, random valid schedules: capacities mostly from 4 to 60, thresholds drawn as distinct counts from 2 to the capacity so that most schedules have several tiers (checked: over 600 of 1 000), prices up to about 2 000 000 F):
    - the final price is a tier's, never above the maximum, and never rises with N;
    - success holds exactly when N ≥ minimum;
    - each threshold gets its own tier's price;
    - deposit and prepaid buyers each pay exactly P in principal;
    - refunds and verified reversals never hold more than the principal captured, with half the principals tiny so that the cap binds; after a late reversal, what's refundable and what's over-recovered are never both above zero, and differ by the balance;
    - every window is exactly half-open.
- **Separate Python check:** Python 3.13 in the session (3.12 on GitHub's runner). It takes the same readings of the spec as the TypeScript, so it would share a misreading; what it checks is the arithmetic, done apart: tiers walked from the top, Python's integers, `datetime` and `timedelta`. It agrees on:
    - validity for 3 000 schedules nudged at each rule's edge, fractional values and unknown models included (both outcomes over 500 times each);
    - every count of 402 valid schedules (the provisional price, the next tier, the close, what's due at pickup and what's returned);
    - 5 000 instants clustered at the windows' boundaries (exactly at the open and at the close, over 300 times each);
    - 1 000 sequences of refund requests with reversals, each followed by a late reversal (a request for exactly what's left, a franc over, and an over-recovery, each over 100 times).
- **Planted faults:** 42 planted one at a time, all 42 caught by the tests. The harness swaps one line, runs `src/money`, `src/time` and `independent.test.ts`, and restores it; it ran in the session only and isn't committed, so the list below is what to plant again by hand:
    - time: `≤` at the 24-hour end; the quote's lifetime a microsecond short; six days for seven; a request active at its expiry; a window's open exclusive; its close inclusive; a cancellation allowed at the cutoff; the roster keeping a hold that expires at the close; the pickup only after the close, not the verification window; a pickup ending as it starts; a bare `bigint` taken for `now`;
    - tiers and the close: the price from the least threshold; failure at the minimum; equal prices allowed; the first tier not at one; a threshold beyond the capacity; the next tier at zero buyers; the provisional price one buyer behind; a count above the capacity; the terms check dropped from `closeOutcome`, `provisionalPrice`, `nextTier` or `maximumPrice`;
    - terms: a deposit a franc above the lowest price; the allocation one short; a fractional threshold, minimum, capacity or allocation accepted; an unknown payment model accepted;
    - deposit and prepayment: a deposit not credited; a prepaid return a franc short; `afterSuccess` not checking the model; `afterSuccess` taking a close that isn't the schedule's;
    - refunds: an `exception` freeing its amount; a `resolved_unpaid` still reserving; verified reversals ignored; a franc over the cap; a refund of zero allowed; a held instruction's amount unchecked; `refundable` going below zero; over-recovery never reported.

  The Python check alone catches 31 of the 42. The other eleven are outside its cases, which hold only valid schedules, valid instructions and server times: the two pickup checks, the bare `bigint`, a count above the capacity, the terms check in each of the four price functions, `afterSuccess`'s checks of the model and of the close, and a held instruction's amount.

## The dev clock on `dev`, and `prod`

With the founder's yes (decision card in the api thread, 2026-12-08 17:20 UTC), `ops dev-clock` ran once from `main`'s head, `5f6c737`, after its `ci` and `deploy-dev` passed. It was run 48119391543, with `--to=2026-12-08T17:44:00Z`. Its `check-commit` found `5f6c737` to be `main`'s head, with `ci` run 48117177730 passed. Then it said: "Postgres reads 2026-12-08T17:32:24.099123Z, and dev's clock 2026-12-08T17:44:00.327234Z, 696 seconds ahead".

| | The real time (UTC) | `GET https://monbro-api-dev.fly.dev/v1/health`, `server_time` |
|---|---|---|
| Before | 17:31:54.139 | 17:31:54.424: no offset |
| After | 17:32:35.027 | 17:44:11.480: 696 seconds ahead |

The API on `dev` read the new offset at its next request, with no restart. `dev`'s clock never moves back, so `dev` stays 11 minutes 36 seconds ahead, and later moves add to it.

`prod` refuses any clock but its own (T5). `services/api/src/time/clock.test.ts`'s "refuses to run prod on a database that has a dev clock (T5)" covers this; `prod`'s query never names the offset. So does `tests/src/db/clock.test.ts`, against Postgres. The API runs `prepareClock` at start, so a `prod` configuration on a database with `app.dev_clock` doesn't start.

## Decisions

- **Amounts are JavaScript safe integers, not `bigint`.** The contract carries them as JSON numbers. They're only added, subtracted and compared, and each is checked with `Number.isSafeInteger`, so no float arithmetic touches money. A campaign's amounts are far below 2⁵³.
- **Instants are `bigint` microseconds.** That is Postgres's precision and the time module's, so a boundary compares exactly. The contract's millisecond instants convert to microseconds exactly; the reverse truncates, so a boundary is compared in microseconds, never after rounding to milliseconds.
- **Branch time doesn't change the windows.** Africa/Ouagadougou is UTC+0 with no daylight saving time, so "seven days" is 7 × 24 hours.
- **Over-recovery is reported, not thrown.** Spec §17 computes outstanding from evidence: captured, less confirmed returns, verified reversals and reserved refunds. A reversal verified after a refund makes it negative. That is a fact about money that moved, not a programming error, so `refundable` gives zero and `overRecovered` the excess, which opens spec §17's recovery case.
- **`resolved_unpaid` is spec §17's resolution, when the partner verified that no money moved.** It's the only state that frees a refund's amount. A resolution found paid is `confirmed`, and a verified retry is a new instruction after the old one is `resolved_unpaid`. This names the spec's states; it decides nothing new.

## Left for later stages

- **Fees** stay out of these sums (spec §13: separate, disclosed components).
- **Spec §17's "amount confirmed"**, which can differ from the amount asked, and cancelling a refund still `due` after an over-recovery, come with Stage 4's refund instructions. So does the lock: the command that reserves a refund first locks the purchase whose principal it is, in T24's order, then reads its instructions and reserves in that one transaction (`reserveRefund`'s comment).
- **The close as a command** comes in Stage 6, with its races (`docs/TECH-DESIGN.md` section 9): its serialization, the roster, the verification window's length and the immutable close id.
- **The read predicates** go into Stage 3's quote reads and reservations, and into Stage 2's requests.
