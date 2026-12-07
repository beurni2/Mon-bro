# Stage 0: the French formatter for amounts and dates

Branch `api/st0-format`, from `main` at `f21a3b6`. Lane: shared (the api thread, as the one session). The web lane asked for it on 2026-12-07, through the coordinator: Studio uses a local helper, flagged for replacement, until this merges. Slice 5 waits on the founder's Supabase `monbro-dev` project (`docs/plans/stage-0.md` section 5, item 4), so this comes first.

## Goal

One formatter in `packages/domain`, shared by the API, the app and the web apps (`docs/TECH-DESIGN.md` section 3: "French formatting of amounts and dates"; section 4, "Formatting comes from `packages/domain` (T48), shared with the web apps"). It covers:
- amounts as "15 000 F CFA";
- the amount a screen reader reads;
- dates in branch time with the day and the hour ("4 décembre à 18 h");
- "Aujourd'hui à 09:05" for something confirmed that day;
- the full date and time for a detail view and assistive technology.

Sources: T1, T4, T48; ux §22 ("read money as an amount plus 'francs CFA'"; "Prix provisoire, treize mille cinq cents francs CFA"), ux §23 ("Dates use local branch time and an explicit day and hour before commitment. Examples use '4 décembre à 18 h'. When a current quote was confirmed on the same day, 'Aujourd'hui à 09:05' is acceptable. Also expose the full timestamp in detail and to assistive technology."); spec §22.

## How it's built

`packages/domain/src/format/`, exported as `@monbro/domain/format`.

- **No `Intl`, no dependency.** Month and weekday names are spelled out in the code, and branch time is computed from the instant.
    - The app runs on Hermes, whose `Intl` support differs from Node's and the browsers'.
    - Pure arithmetic gives the same text on the API, in the app and in the web apps, and in their snapshot tests.
- **Branch time.** Every branch is in Burkina Faso, whose one zone, `Africa/Ouagadougou`, is UTC+0 with no daylight saving time. Node 26's time-zone data (ICU 78.3, tz 2026e) gives UTC+0 from 1970 to 2027. The formatter names the zone (`BRANCH_TIME_ZONE`) and takes no zone argument: a second zone needs this module changed, with its offsets. The tests check every output against Node's own time-zone data for Africa/Ouagadougou from 1990 to 2040, so the UTC+0 claim is checked in `ci`, with `Intl` used only there.
- **The clock is the server's (T1).** A function that needs today (for "Aujourd'hui" or for the year) takes `now` as an argument. Nothing reads the device clock. `now` is the server's current time as the app keeps it (the last `server_time` plus the time elapsed since), never a cached answer's own `server_time`: a list read offline the next morning would otherwise still say "Aujourd'hui" (T52).
- **Input.** An instant is the contract's UTC form (`2026-12-02T08:40:00Z`, with one to three digits of milliseconds) or a `Date` from any realm. It's parsed from its parts with `Date.UTC`, never `Date.parse`, whose handling of anything but exactly three digits of milliseconds differs between engines; an impossible day, hour, minute or second is refused. Anything else throws a `RangeError`. So does an amount that isn't a whole, non-negative, safe number of francs (T38).

## The functions and their text

| Function | Example | Rule |
|---|---|---|
| `formatAmount(15000)` | `15 000 F CFA` | Groups of three split by U+202F; U+00A0 before "F" and before "CFA", so the number and its unit stay together (T48; ux §22) |
| `formatAmountShort(13500)` | `13 500 F` | The specs' short form inside cards and actions ("Prix provisoire · 12 000 F", spec §22; "Je participe · 3 000 F", spec §10.3 and ux B16); a payment button that takes the money, and a receipt, use `formatAmount`, which repeats the currency (T48) |
| `spokenAmount(13500)` | `13500 francs CFA` | For an accessibility label. The figure without separators, which screen readers read as one number ("treize mille cinq cents"), and "francs CFA" in words (ux §22); "franc" for 0 and 1, as French writes it |
| `formatDateTime(at, { now })` | `4 décembre à 18 h`, `2 décembre à 08:40`, `1er janvier 2027 à 0 h` | The day and the hour in branch time (T4). The year only when it isn't `now`'s year (FQ29) |
| `formatConfirmedAt(at, { now, start })` | `Aujourd’hui à 09:05` as a label or at a sentence's start; `aujourd’hui à 09:05` inside a sentence | "Aujourd'hui" only for a confirmation made on `now`'s branch day (ux §23). Another day reads `1er décembre à 09:05` as a label and `le 1er décembre à 09:05` inside a sentence, so "Confirmé {when}" reads right either way |
| `formatFullDateTime(at)` | `mercredi 2 décembre 2026 à 08:40` | The detail view and assistive technology (T4; ux §23) |

- **The time of day (FQ29).** The specs give two examples only: "4 décembre à 18 h" and "Aujourd'hui à 09:05". The default, for the founder to confirm:
    - a whole hour reads "18 h", "8 h" or "0 h", and any other time "08:40", as in the spec's example, so "9 h" and "09:05" differ in their leading zero;
    - midnight is "0 h", which on a deadline some read as the end of the day; deadlines in the specs fall on the hour in the day ("18 h");
    - the year shows only when it isn't today's;
    - seconds are dropped, not rounded, so 17:59:59 reads "17:59", never "18 h".

    The other reading is "8 h 40" everywhere.
- The first of the month is "1er", as French writes it. The apostrophe in "Aujourd’hui" is U+2019, the specs' own.
- A no-break space (U+00A0) joins the day and its month, the month and its year, and the hour and its "h", so none of them part at a line end (ux §22: "keep numbers with units").

## Tests first

`packages/domain/src/format/format.test.ts`:
- amounts:
    - 0, 999, 1 000, 15 000, 110 000 and 1 000 000;
    - the exact characters (U+202F, U+00A0);
    - every value from 0 to 100 000 and around each power of ten, read back to the same number;
    - refusals: negative, fractional, `NaN`, infinite and unsafe amounts;
- `spokenAmount`: "13500 francs CFA", with no separator in the figure;
- dates:
    - whole and part hours;
    - midnight;
    - the first of the month;
    - the year shown only across a year boundary;
    - seconds dropped;
    - an instant with milliseconds;
    - a `Date` argument;
    - refusals: a non-UTC offset, a local time, a date-only string, impossible days, hours, minutes and seconds, four digits of milliseconds, a lower-case "z", and an invalid date;
    - a `Date` from another realm;
    - every output from 1990 to 2040, every 37 h 13 min, against Node's own time-zone data for Africa/Ouagadougou (`Intl`, in the test only);
- `formatConfirmedAt`: the same branch day (start and inline), the day before (as a label, and with "le" inside a sentence), and the last minute of the day.
- `formatFullDateTime`: each of the seven weekdays across a week.

## Done when

`pnpm -r run test`, `lint`, `typecheck`, `format:check` and `lint:copy` pass; `ci` is green; a fresh subagent's review is answered; the founder approves. Then the coordinator tells the web lane, which replaces its local helper.
