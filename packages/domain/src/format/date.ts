// Dates in branch time (T4; ux §23): "4 décembre à 18 h", "Aujourd’hui à 09:05" for a confirmation
// made that day, and the full date for the detail view and assistive technology. Today is the
// server's: a function that needs it takes `now`, from the answer's `server_time` (T1).
//
// No Intl: the app runs on Hermes, whose Intl differs from Node's and the browsers', so the names
// are spelled out here and the text is the same everywhere. Every branch is in Burkina Faso, whose
// one zone is UTC+0 with no daylight saving time (docs/plans/stage-0-format.md).

/** The one zone branches are in. A second zone needs this module changed, with its offsets. */
export const BRANCH_TIME_ZONE = "Africa/Ouagadougou";
const BRANCH_OFFSET_MS = 0;

const MONTHS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
] as const;
const WEEKDAYS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"] as const;

/** The contract's instant: UTC, to the second, with up to three digits of milliseconds. */
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{1,3})?Z$/u;

export type Instant = string | Date;

interface BranchTime {
  year: number;
  month: number; // 0 to 11
  day: number;
  weekday: number; // 0 is Sunday
  hour: number;
  minute: number;
}

function toMs(at: Instant): number {
  if (at instanceof Date) {
    const ms = at.getTime();
    if (Number.isNaN(ms)) throw new RangeError("An invalid Date");
    return ms;
  }
  const match = INSTANT.exec(at);
  if (!match) throw new RangeError(`An instant is UTC, as "2026-12-02T08:40:00Z": got ${JSON.stringify(at)}`);
  const ms = Date.parse(at);
  const date = new Date(ms);
  // Date.parse accepts 30 February; the parts must survive the round trip.
  if (
    Number.isNaN(ms) ||
    date.getUTCFullYear() !== Number(match[1]) ||
    date.getUTCMonth() + 1 !== Number(match[2]) ||
    date.getUTCDate() !== Number(match[3])
  ) {
    throw new RangeError(`Not a real date: ${JSON.stringify(at)}`);
  }
  return ms;
}

function branchTime(at: Instant): BranchTime {
  const local = new Date(toMs(at) + BRANCH_OFFSET_MS);
  return {
    year: local.getUTCFullYear(),
    month: local.getUTCMonth(),
    day: local.getUTCDate(),
    weekday: local.getUTCDay(),
    hour: local.getUTCHours(),
    minute: local.getUTCMinutes(),
  };
}

/** "18 h" on the hour, otherwise "08:40", as the spec's examples write them (FQ29). Seconds are dropped. */
function timeOfDay(t: BranchTime): string {
  if (t.minute === 0) return `${String(t.hour)}\u00A0h`;
  return `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}`;
}

function dayOfMonth(t: BranchTime): string {
  return t.day === 1 ? "1er" : String(t.day);
}

function date(t: BranchTime, withYear: boolean): string {
  const month = MONTHS[t.month] ?? "";
  return `${dayOfMonth(t)}\u00A0${month}${withYear ? `\u00A0${String(t.year)}` : ""}`;
}

/** "4 décembre à 18 h", "2 décembre à 08:40"; the year only when it isn't today's (T4). */
export function formatDateTime(at: Instant, options: { now: Instant }): string {
  const t = branchTime(at);
  const today = branchTime(options.now);
  return `${date(t, t.year !== today.year)} à ${timeOfDay(t)}`;
}

/**
 * "Aujourd’hui à 09:05" (or "aujourd’hui à 09:05" inside a sentence) for a confirmation made on
 * the server's branch day; another day reads as `formatDateTime` (ux §23).
 */
export function formatConfirmedAt(at: Instant, options: { now: Instant; start: boolean }): string {
  const t = branchTime(at);
  const today = branchTime(options.now);
  if (t.year === today.year && t.month === today.month && t.day === today.day) {
    return `${options.start ? "Aujourd\u2019hui" : "aujourd\u2019hui"} à ${timeOfDay(t)}`;
  }
  return formatDateTime(at, { now: options.now });
}

/** "mercredi 2 décembre 2026 à 08:40": the detail view and assistive technology (T4; ux §23). */
export function formatFullDateTime(at: Instant): string {
  const t = branchTime(at);
  return `${WEEKDAYS[t.weekday] ?? ""} ${date(t, true)} à ${timeOfDay(t)}`;
}
