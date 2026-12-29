# Stage 0: spike SP3, time and money

Branch `api/st0-sp3`, from `main` at `0e848ef`. Lane: api (`docs/plans/stage-0.md`, slice 11). No freeze: it touches no CI configuration. The report is `docs/spikes/SP3.md`.

## Goal

`docs/MILESTONES.md`, Stage 0, "Spikes": prove the time module's windows (the 24-hour quote, the campaign's `[open, close)`, the request's seven days) and `packages/domain`'s money arithmetic (F07's table at N = 7, 10, 17, 19, 20, 24 and 30; F09; F12's cap). Prove them with property tests, and check them against a separate computation in Python. Show the dev clock moving `server_time` on `dev`, and a `prod` configuration refusing it (T5).

Sources: spec §4 (seven days, the V1 default), §6 (the read contract: `confirmed_at ≤ now < confirmed_at + 24 h`), §10.1 and §10.2 (tiers and their rules, the fan example), §11 (the five-minute hold, a test default), §12 (`[open, close)`, the cutoff roster's holds "with an expiry strictly later than the closing instant", the final price), §13 (amounts and the worked figures), §17 (what is outstanding: captured, less verified reversals and refunds held); T1 to T5, T31, T32, T36, T38, T39, T41; F07, F09, F12; `docs/TECH-DESIGN.md` sections 3 and 9 (domain: Vitest and fast-check, pure).

## What it builds

The code is clean enough to keep: Stage 2's requests, Stage 3's quotes and Stage 6's campaigns will call it.

### `packages/domain/src/time/` (`@monbro/domain/time`)

Pure functions on instants as whole epoch microseconds (`bigint`): Postgres's precision and the time module's (`ServerNow.epochMicroseconds`). Nothing here reads a clock, and `eslint.config.js` refuses one. `now` is always an argument, the server's time as a `ServerTime` (`{ epochMicroseconds }`, which `ServerNow` is), so a stored instant can't stand in for it (T1).

| Function | Rule | Source |
|---|---|---|
| `quoteIsCurrent(confirmedAt, now)` | `confirmedAt ≤ now < confirmedAt + 24 h` | T2, spec §6 |
| `quoteExpiresAt(confirmedAt)` | `confirmedAt + 24 h` | T2 |
| `isWithin(window, now)` | `open ≤ now < close` | T3, spec §12 |
| `mayCancel(cutoff, now)` | `now < cutoff`: at the cutoff, refused | T3 |
| `inCutoffRoster(holdExpiresAt, close)` | a hold's expiry strictly later than the close | spec §12, step 1 |
| `requestExpiresAt(from)` and `requestIsActive(expiresAt, now)` | the expiry is stored: seven days of 24 hours from the publication or the last extension, which renews it; active while `now < expiresAt` (branch time is UTC+0 with no daylight saving, so a calendar week is the same) | spec §4 |
| `campaignTimeProblems({ open, close, cancellationCutoff, pickupStart, pickupEnd }, verificationWindow)` | coded problems: `open < close`, `open ≤ cutoff ≤ close`, the pickup starting no earlier than the close plus the verification window (finalization), and ending after it starts | T31, spec §10.2, §12 steps 3 and 4 |

### `packages/domain/src/money/` (`@monbro/domain/money`)

Amounts are whole francs as JavaScript numbers, each checked to be a safe integer (T38). Only addition, subtraction and comparison are used, so there's no floating-point arithmetic.

| Function | Rule | Source |
|---|---|---|
| `scheduleProblems(schedule, model)` | coded problems (`{ code, detail }`) for the money terms of T31: the first tier at one buyer; thresholds unique, increasing, within capacity; prices positive whole francs, strictly falling; minimum between 1 and capacity; allocated ≥ capacity; counts whole; a deposit positive and ≤ the lowest price; a known payment model | T31, spec §10.2 |
| `provisionalPrice(schedule, confirmed)` | the price of the greatest threshold ≤ `max(confirmed, minimum)`: until the minimum is reached, the maximum (ADR-085; `max(confirmed, 1)` before it) | spec §10.3, §11 |
| `nextTier(schedule, confirmed)` | the next threshold above, its price and how many more buyers unlock it ("Three more unlock 12 000 F") | spec §10.3 |
| `closeOutcome(schedule, n)` | `n < minimum`: failed; otherwise successful at the price of the greatest threshold ≤ `n` | T36, spec §12 step 4 |
| `upfront(schedule, model)` | `D` for a deposit, `M` (the price at the minimum, ADR-085; the first tier's before it) for full prepayment | spec §10.2 |
| `afterSuccess(schedule, model, close)` | from the schedule's own successful close, never a bare price (T28): deposit: `P − D` at pickup, nothing returned; prepaid: `M − P` returned, nothing at pickup | T39, spec §13 |
| `refundable({ captured, reversed }, instructions)` | spec §17: the principal captured, less verified reversals to the payer, less every refund instruction that holds money (any state but `resolved_unpaid`, the resolution verified as never paid). Never below zero. A failure, a cancellation or no supply returns this: all remaining principal | T39, T41, F12, spec §17 |
| `overRecovered({ captured, reversed }, instructions)` | how far verified reversals and held refunds exceed the capture; `refundable` is then zero, and the caller opens spec §17's recovery case | T39, spec §17 |
| `reserveRefund(principal, instructions, amount)` | refuses an amount above `refundable` | T41, F12 |

### The independent check

`packages/domain/src/independent.py`, run by `independent.test.ts` with `python3 -I`. The test generates cases with fast-check: tier tables, payment models, counts, refund sequences and instants around each boundary. It sends them to the script as JSON on standard input, and compares every answer. The script takes the same readings of the spec as the TypeScript, so it would share a misreading; what it checks is the arithmetic, done separately. It walks the tiers from the top, uses Python's own integers, and does its time arithmetic with `datetime` and `timedelta`, which are exact to the microsecond. It runs in `ci`'s `unit` step with the rest of `@monbro/domain`'s tests. GitHub's `ubuntu-24.04` runner has Python 3.

### The dev clock on `dev`

This needs the founder's yes, asked by decision card on 2026-12-08: the clock never moves back.
1. Read `GET https://monbro-api-dev.fly.dev/v1/health`'s `server_time`.
2. Run `ops dev-clock --to=<about ten minutes ahead>` once, from `main`'s head after its `ci` passed.
3. Read `server_time` again: it's ahead of the real time by the offset the script printed.

`prod`'s refusal is already proved, by `services/api/src/time/clock.test.ts` ("refuses to run prod on a database that has a dev clock") and `tests/src/db/clock.test.ts`. The report cites both.

## Tests first

- **Examples** (`money.test.ts`, `windows.test.ts`): the spec's own figures.
    - F07: N = 7 fails; 10, 17, 19, 20, 24 and 30 give 13 500, 13 500, 13 500, 12 000, 12 000 and 10 000.
    - F09: at 30, a 3 000 deposit leaves 7 000; full prepayment returns 5 000 and leaves 0; both at the same P.
    - F12: 15 000 captured, 5 000 in flight, the merchant can't supply: 10 000 more, 15 000 in all, and nothing above it.
    - spec §13: at 24, 9 000 and 3 000; at 7, 3 000 or 15 000 back.
    - spec §10.3: at 17 of 30, 13 500 and three more for 12 000.
    - spec §12: 19 with an unresolved hold gives 13 500, 20 gives 12 000.
    - A quote exactly 24 hours old, and a microsecond before; `[open, close)` at both ends; the seventh day's last microsecond.
- **Properties** (fast-check), over random valid schedules:
    - the final price is a tier's price, never rises as N grows, and is never above M;
    - the price of each tier's threshold is that tier's price;
    - success iff N ≥ minimum;
    - deposit and prepaid give the same P, and principal plus what's paid at the counter, less what's returned, equals P;
    - for any refund sequence, the reserved total never exceeds the principal captured;
    - every window is half-open, with exact boundaries.
- **Refusals**: invalid schedules (each T31 money rule broken alone), counts outside `0..capacity`, non-integer or unsafe amounts.
- **Planted faults**, recorded in the report: `≤` for `<` at the 24-hour end, the price from the least threshold above N, a deposit allowed above the lowest price, an instruction resolved as never paid still reserving, and others. Each must fail a test.

## Not in this slice

Fees: spec §13 keeps them apart from principal, and the spike covers principal only, as F07, F09 and F12 do. The close's serialization, the roster and the verification window are commands, for Stage 6, with the races of `docs/TECH-DESIGN.md` section 9.

## Records

This branch also records PR #29's merge (`0e848ef`) in the journal, and rewrites `docs/PROGRESS.md`'s api section, which still says slice 8c's PR 1 is in progress. It also writes `docs/plans/stage-0-deploy.md` section 9, PR #28 as built (left over from PR #28: three `ops` deploys, `check-commit`, the step limits, `deploy-dev` run 48099430479).
