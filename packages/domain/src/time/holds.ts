// An ordinary reservation's deadline (spec §14; FQ25, FQ47; T1, T3). Pure: nothing here reads a clock; the
// reservation's instant is the server's, after the command's locks. Instants are whole epoch microseconds.
// Branch time is Africa/Ouagadougou, UTC+0 with no daylight saving time, so a branch's hours, in branch
// time, are UTC hours, and every day has 24 of them.

const MICROSECONDS_PER_MINUTE = 60_000_000n;
const MICROSECONDS_PER_DAY = 24n * 60n * MICROSECONDS_PER_MINUTE;

/** An ordinary hold lasts 24 hours (spec §14; FQ25 keeps it until calibration). */
export const HOLD_LIFETIME = 24n * 60n * MICROSECONDS_PER_MINUTE;

/** A place in a Plan d'offre is held five minutes while its payment is asked for (T35; FQ25). */
export const PLACE_LIFETIME = 5n * MICROSECONDS_PER_MINUTE;

/** What a buyer read before paying for a place holds ten minutes, and never past the plan's close (T33; spec §11). */
export const CAMPAIGN_QUOTE_LIFETIME = 10n * MICROSECONDS_PER_MINUTE;

export type Weekday = "monday" | "tuesday" | "wednesday" | "thursday" | "friday" | "saturday" | "sunday";

/** One opening period in branch time, as the contract's OpeningHours: `opens` before `closes`, "HH:MM". */
export interface OpeningPeriod {
  readonly day: Weekday;
  readonly opens: string;
  readonly closes: string;
}

const WEEKDAYS: readonly Weekday[] = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];
const TIME = /^([01][0-9]|2[0-3]):([0-5][0-9])$/u;

function minutes(text: string): bigint {
  const match = TIME.exec(text);
  if (match?.[1] === undefined || match[2] === undefined) throw new TypeError(`holds: "${text}" isn't a time "HH:MM"`);
  return BigInt(Number(match[1]) * 60 + Number(match[2]));
}

/** Days since the epoch's day, which was a Thursday, as a Monday-first weekday's index. */
function weekdayOf(day: bigint): number {
  return Number((((day + 3n) % 7n) + 7n) % 7n);
}

function floorDiv(value: bigint, by: bigint): bigint {
  const quotient = value / by;
  return value % by < 0n ? quotient - 1n : quotient;
}

/**
 * The deadline of a reservation made at `reservedAt` (FQ47's default): 24 hours after it; if that instant
 * falls while the branch is closed by its hours, the end of the branch's next opening period after it, so a
 * hold is never shorter than 24 hours. Each period is half-open (T3): open from `opens`, closed from
 * `closes`; periods that overlap or touch are one opening, so the deadline is never an instant the branch
 * stays open past. A branch with no hours keeps 24 hours.
 */
export function holdDeadline(reservedAt: bigint, hours: readonly OpeningPeriod[]): bigint {
  if (typeof reservedAt !== "bigint") throw new TypeError("holds: reservedAt is an instant in epoch microseconds");
  const at = reservedAt + HOLD_LIFETIME;
  if (hours.length === 0) return at;
  const periods = hours.map((period) => {
    const day = WEEKDAYS.indexOf(period.day);
    const opens = minutes(period.opens);
    const closes = minutes(period.closes);
    if (day < 0 || opens >= closes) throw new TypeError("holds: a period is a weekday, opening before it closes");
    return { day, opens: opens * MICROSECONDS_PER_MINUTE, closes: closes * MICROSECONDS_PER_MINUTE };
  });
  // The openings from the day before `at` to a week after it, which hold every period once at least: each
  // day's periods as instants, in order, those that overlap or touch made one.
  const today = floorDiv(at, MICROSECONDS_PER_DAY);
  const instants: { opens: bigint; closes: bigint }[] = [];
  for (let day = today - 1n; day <= today + 8n; day += 1n) {
    const start = day * MICROSECONDS_PER_DAY;
    for (const period of periods) {
      if (period.day === weekdayOf(day)) instants.push({ opens: start + period.opens, closes: start + period.closes });
    }
  }
  instants.sort((a, b) => (a.opens < b.opens ? -1 : a.opens > b.opens ? 1 : 0));
  const openings: { opens: bigint; closes: bigint }[] = [];
  for (const one of instants) {
    const last = openings.at(-1);
    if (last !== undefined && one.opens <= last.closes)
      last.closes = one.closes > last.closes ? one.closes : last.closes;
    else openings.push({ ...one });
  }
  for (const opening of openings) {
    if (opening.opens <= at && at < opening.closes) return at;
    if (opening.opens > at) return opening.closes;
  }
  return at;
}
