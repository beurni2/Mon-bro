# SP3: time and money

Stage 0, slice 11, api lane, branch `api/st0-sp3` (`docs/plans/stage-0-sp3.md`). Written on 2026-12-08.

**Result: the unknowns are retired.** Every figure in F07, F09 and F12 comes out of `@monbro/domain`, and so does every boundary of the 24-hour quote, the campaign's `[open, close)` and the request's seven days. Property tests hold over random valid schedules, and an independent Python computation agrees on every case. `dev`'s clock moved `server_time` forward on `dev`, and `prod`'s refusal of a dev clock is tested.

## What was built

- **`packages/domain/src/time/windows.ts`** (`@monbro/domain/time`): `quoteIsCurrent`, `isWithin`, `mayCancel`, `inCutoffRoster`, `requestIsActive` and `campaignTimeProblems`. Instants are whole epoch microseconds (`bigint`), the time module's precision, and `now` is always the server's time, passed in (T1).
- **`packages/domain/src/money/`** (`@monbro/domain/money`):
    - `scheduleProblems`: T31's money rules;
    - `provisionalPrice`, `nextTier` and `closeOutcome`: the tiers and the close;
    - `upfront`, `afterSuccess` and `afterFailure`: deposit and prepayment;
    - `refundable` and `reserveRefund`: the refund cap.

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
- **F12:** 15 000 F captured, 5 000 F in flight, and the merchant can't supply. Then 10 000 F more is due, 15 000 F in all, and one franc more is refused. Both stay reserved through every state until each is confirmed, or verified as never paid (`voided`).
- **Windows:**
    - a quote confirmed at 08:40 is current until 08:39:59.999999 the next day, and excluded at 08:40:00 exactly;
    - a request published on 2 December at 08:40 is active until the microsecond before 9 December at 08:40;
    - a campaign admits at its opening instant and refuses at its close;
    - a cancellation at the cutoff is refused;
    - a hold that expires at the close is not in the cutoff roster.

## How it was checked

- **Examples and refusals:** `money.test.ts` (17 tests) and `windows.test.ts` (9). Each T31 money rule broken alone is named. So are a count outside 0 to the capacity, an amount that isn't a whole franc, an unknown refund state, and holdings above the capture.
- **Properties** (fast-check 4.11.0, 100 runs each, random valid schedules: capacities up to 60, up to seven tiers, prices up to about 2 000 000 F):
    - the final price is a tier's, never above the maximum, and never rises with N;
    - success holds exactly when N ≥ minimum;
    - each threshold gets its own tier's price;
    - deposit and prepaid buyers each pay exactly P in principal;
    - refunds never hold more than the principal captured;
    - every window is exactly half-open.
- **Independent check:** Python 3.13 in the session (3.12 on GitHub's runner), from the spec's text. It agrees on:
    - validity for 3 000 schedules nudged at each rule's edge (both outcomes over 500 times each);
    - every count of 402 valid schedules (the provisional price, the next tier, the close, what's due at pickup and what's returned);
    - 5 000 instants clustered at the windows' boundaries;
    - 1 000 sequences of refund requests.
- **Planted faults:** 23 planted, all 23 caught. Among them:
    - `≤` at the 24-hour end;
    - six days for seven;
    - a cancellation allowed at the cutoff;
    - the price from the least threshold;
    - failure at the minimum;
    - a deposit a franc above the lowest price;
    - a deposit not credited;
    - a voided refund still reserving, an `exception` freeing its amount, and a franc over the cap.

  The Python check alone catches 21 of the 23. The other two, a pickup at the close and a count above the capacity, are outside its scope.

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
- **Instants are `bigint` microseconds.** That is Postgres's precision and the time module's, so a boundary compares exactly. The contract's millisecond instants convert without loss.
- **Branch time doesn't change the windows.** Africa/Ouagadougou is UTC+0 with no daylight saving time, so "seven days" is 7 × 24 hours.

## Left for later stages

- **Fees** stay out of these sums (spec §13: separate, disclosed components).
- **The close as a command** comes in Stage 6, with its races (`docs/TECH-DESIGN.md` section 9): its serialization, the roster, the verification window and the immutable close id.
- **The read predicates** go into Stage 3's quote reads and reservations, and into Stage 2's requests.
