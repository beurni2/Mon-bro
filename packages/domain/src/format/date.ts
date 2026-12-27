// Dates in branch time (T4; ux §23): "4 décembre à 18 h", "Aujourd’hui à 09:05" for a confirmation
// made that day, and the full date for the detail view and assistive technology. Today is the
// server's (T1): a function that needs it takes `now`, the server's current time as the app keeps
// it (the last `server_time` plus the time elapsed since), never a cached answer's own
// `server_time`, which would say "Aujourd’hui" a day late on a screen read offline (T52).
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
const INSTANT = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?Z$/u;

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
  if (typeof at === "string") return parseInstant(at);
  // A Date from any realm (an iframe, a worker, `node:vm`), not only this one.
  const ms = Object.prototype.toString.call(at) === "[object Date]" ? at.getTime() : Number.NaN;
  if (Number.isNaN(ms)) throw new RangeError("An instant is a valid Date or a UTC string");
  return ms;
}

/**
 * Parsed from its parts with Date.UTC, never Date.parse: the standard defines Date.parse only for
 * exactly three digits of milliseconds and engines differ beyond it (V8 turns 30 February into
 * 2 March), while Date.UTC is exact everywhere, Hermes included.
 */
function parseInstant(text: string): number {
  const match = INSTANT.exec(text);
  if (!match) throw new RangeError(`An instant is UTC, as "2026-12-02T08:40:00Z": got ${JSON.stringify(text)}`);
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const millisecond = Number((match[7] ?? "").padEnd(3, "0"));
  const ms = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const date = new Date(ms);
  // Date.UTC rolls 30 February over into March and 24:00 into the next day: the parts must survive.
  if (
    hour > 23 ||
    minute > 59 ||
    second > 59 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError(`Not a real instant: ${JSON.stringify(text)}`);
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

/** "4 décembre à 18 h", "2 décembre à 08:40" (T4); the year only when it isn't today's (FQ29). */
export function formatDateTime(at: Instant, options: { now: Instant }): string {
  const t = branchTime(at);
  const today = branchTime(options.now);
  return `${date(t, t.year !== today.year)} à ${timeOfDay(t)}`;
}

/**
 * "vendredi 4 décembre à 18 h": a plan's close and its pickup days, where the weekday helps (ux §11).
 * The year only when it isn't today's, as `formatDateTime`.
 */
export function formatDayTime(at: Instant, options: { now: Instant }): string {
  return `${WEEKDAYS[branchTime(at).weekday] ?? ""} ${formatDateTime(at, options)}`;
}

/** "5 décembre": a day alone, as in "du 5 décembre au 11 décembre"; the year only when it isn't today's. */
export function formatDay(at: Instant, options: { now: Instant }): string {
  const t = branchTime(at);
  return date(t, t.year !== branchTime(options.now).year);
}

/** "18 h", "18:10": the time alone, beside a day already said. */
export function formatTime(at: Instant): string {
  return timeOfDay(branchTime(at));
}

/**
 * For a confirmation (ux §23). On the server's branch day: "Aujourd’hui à 09:05" as a label or at
 * the start of a sentence (`start: true`), "aujourd’hui à 09:05" inside one. On another day:
 * "1er décembre à 09:05" as a label, "le 1er décembre à 09:05" inside a sentence, so that
 * "Confirmé {when}" reads "Confirmé aujourd’hui à 08:40" or "Confirmé le 1er décembre à 09:05".
 */
export function formatConfirmedAt(at: Instant, options: { now: Instant; start: boolean }): string {
  const t = branchTime(at);
  const today = branchTime(options.now);
  if (t.year === today.year && t.month === today.month && t.day === today.day) {
    return `${options.start ? "Aujourd\u2019hui" : "aujourd\u2019hui"} à ${timeOfDay(t)}`;
  }
  const other = formatDateTime(at, { now: options.now });
  return options.start ? other : `le ${other}`;
}

/** "mercredi 2 décembre 2026 à 08:40": the detail view and assistive technology (T4; ux §23). */
export function formatFullDateTime(at: Instant): string {
  const t = branchTime(at);
  return `${WEEKDAYS[t.weekday] ?? ""} ${date(t, true)} à ${timeOfDay(t)}`;
}
