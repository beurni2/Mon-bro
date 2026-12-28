// The days and hours a shop's words name (ai §10.1; T1, T67; docs/plans/stage-6-guided-terms.md section 2):
// « vendredi à 18 h », « demain », « dans 5 jours », « le 4 janvier », « de samedi à lundi ». The model only says
// which words are about the end of a plan, or about collecting; the day is read here, from those words and the
// server's own clock, in branch time. What names no one day (« la semaine prochaine », « le 5 du mois prochain », « le 31
// février », a Friday that isn't one) is none: the shop picks it on the page.

import { dayOf } from "../time/instants.ts";
import { inFigures } from "./amounts.ts";

const DAY_US = 86_400_000_000n;

const WEEKDAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MONTHS: readonly (readonly string[])[] = [
  ["janvier", "janv"],
  ["fevrier", "fevr", "fev"],
  ["mars"],
  ["avril", "avr"],
  ["mai"],
  ["juin"],
  ["juillet", "juil"],
  ["aout"],
  ["septembre", "sept"],
  ["octobre", "oct"],
  ["novembre", "nov"],
  ["decembre", "dec"],
];

/** A day as the words name it, before it's placed after another. */
type Named =
  | { readonly by: "after"; readonly days: number }
  /** The day after the one it's told from: « le lendemain ». */
  | { readonly by: "next" }
  /** Monday is 0; « vendredi », « lundi prochain » (never today) and « vendredi de la semaine prochaine ». */
  | { readonly by: "weekday"; readonly weekday: number; readonly of: "coming" | "next" | "nextWeek" }
  /** « Le 4 », « le 4 janvier »; and the day of the week said beside it, which must be its own. */
  | {
      readonly by: "date";
      readonly day: number;
      readonly month?: number;
      readonly year?: number;
      readonly weekday?: number;
    };

/** `words` in lower case, without accents, their numbers in figures, « 18:30 » as « 18 h 30 », and only a date's signs. */
const plain = (words: string): string =>
  inFigures(words)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(
      /(?<!\d)(\d{1,2}) ?[:h] ?([0-5]\d)(?!\d| ?(?:jan|f[eé]v|mar|avr|mai|jui|ao[uû]|sep|oct|nov|d[eé]c))/gu,
      "$1 h $2 ",
    )
    .replaceAll(/[^\p{L}\p{N}/]+/gu, " ")
    .replaceAll(/\b(\d+) ?er\b/gu, "$1")
    .replaceAll(/\bune? (?=(?:jour|semaine|heure)\b)/gu, "1 ")
    .trim();

const MONTH = MONTHS.flat().join("|");
/** An hour, with its minutes: none of a date's numbers. */
const HOUR = String.raw`\d{1,2} ?(?:heures?|h)(?: ?[0-5]\d)?(?![\p{L}\p{N}])`;
const DAYS_NAMED = new RegExp(
  [
    String.raw`(?<today>aujourd hui|ce (?:soir|midi|matin))`,
    String.raw`(?<afterTomorrow>apres ?demain)`,
    String.raw`(?<tomorrow>demain)`,
    String.raw`(?<next>lendemain|jour (?:d )?apres|jour suivant)`,
    String.raw`dans (?<count>\d{1,3}) ?(?<unit>jours?|semaines?|heures?|h)`,
    String.raw`(?<weekday>${WEEKDAYS.join("|")})(?:(?<nextWeek> (?:de )?(?:la )?semaine prochaine)|(?<nextOne> prochain))?(?: (?<weekdayDay>\d{1,2})(?: (?<weekdayMonth>${MONTH})(?: (?<weekdayYear>20\d\d))?)?(?! ?(?:h|heures?)\b)(?![\d/]))?`,
    String.raw`(?<day>\d{1,2}) (?<month>${MONTH})(?: (?<year>20\d\d))?`,
    String.raw`(?<slashDay>\d{1,2})/(?<slashMonth>\d{1,2})(?:/(?<slashYear>(?:20)?\d\d))?`,
    String.raw`(?<alone>(?<=\b(?:le|au|du) )\d{1,2}|\d{1,2}(?= au \d))(?! ?(?:h|heures?|jours?|pieces?|acheteurs?|mille|f|fcfa)\b)`,
  ]
    .map((each) => String.raw`(?<![\p{L}\p{N}/])(?:${each})(?![\p{L}\p{N}/])`)
    .join("|"),
  "gu",
);

/**
 * What leaves the day open when it's said beside one: a week, a month, « ou », a start, a day before or after it, or any
 * other number (« le 4-01 », « dans 10 à 15 jours »).
 */
const OPEN = new RegExp(
  String.raw`(?<!\p{L})(?:semaines?|mois|${MONTH}|week|prochaine?s?|suivante?|autre|chaque|tous|toutes|sauf|pas|jamais|une? a|avant|apres(?! midi)|veille|ou|commenc\p{L}*|demarr\p{L}*|debut\p{L}*|ouv\p{L}*|ferm\p{L}*|publi\p{L}*|lanc\p{L}*|premiere?|dernier|epuis\p{L}*|\p{L}+ieme|\d+(?:e|eme)?)(?!\p{L})`,
  "u",
);

const monthOf = (name: string): number => MONTHS.findIndex((names) => names.includes(name)) + 1;

/** What `text`, plain, says beside the days it names and its hours. */
const besides = (text: string): string =>
  text.replaceAll(DAYS_NAMED, " ").replaceAll(new RegExp(HOUR, "gu"), " ").replaceAll(/ +/gu, " ");
/** Whether the words speak of a day, named or left open: an hour alone doesn't. */
export const saysDay = (words: string): boolean => {
  const text = plain(words);
  return text.search(DAYS_NAMED) >= 0 || OPEN.test(besides(text));
};

/** What the words name, in their order; nothing when they leave a day open. */
function namedIn(words: string): readonly Named[] {
  const text = plain(words);
  if (OPEN.test(besides(text))) return [];
  return [...text.matchAll(DAYS_NAMED)].flatMap(({ groups = {} }): readonly Named[] => {
    const weekday = groups["weekday"] === undefined ? undefined : WEEKDAYS.indexOf(groups["weekday"]);
    const date = (day: string, month?: string | number, year?: string): readonly Named[] => [
      {
        by: "date",
        day: Number(day),
        ...(month === undefined ? {} : { month: typeof month === "number" ? month : monthOf(month) }),
        ...(year === undefined ? {} : { year: Number(year) }),
        ...(weekday === undefined ? {} : { weekday }),
      },
    ];
    if (groups["today"] !== undefined) return [{ by: "after", days: 0 }];
    if (groups["tomorrow"] !== undefined) return [{ by: "after", days: 1 }];
    if (groups["afterTomorrow"] !== undefined) return [{ by: "after", days: 2 }];
    if (groups["next"] !== undefined) return [{ by: "next" }];
    if (groups["count"] !== undefined) {
      const count = Number(groups["count"]);
      const unit = groups["unit"] ?? "";
      if (unit.startsWith("jour")) return [{ by: "after", days: count }];
      if (unit.startsWith("semaine")) return [{ by: "after", days: count * 7 }];
      return count > 0 && count % 24 === 0 ? [{ by: "after", days: count / 24 }] : [];
    }
    if (groups["weekdayDay"] !== undefined)
      return date(groups["weekdayDay"], groups["weekdayMonth"], groups["weekdayYear"]);
    if (weekday !== undefined) {
      const of = groups["nextWeek"] !== undefined ? "nextWeek" : groups["nextOne"] !== undefined ? "next" : "coming";
      return [{ by: "weekday", weekday, of }];
    }
    if (groups["day"] !== undefined) return date(groups["day"], groups["month"], groups["year"]);
    if (groups["slashDay"] !== undefined)
      return date(groups["slashDay"], Number(groups["slashMonth"]), groups["slashYear"]?.padStart(4, "20"));
    return groups["alone"] === undefined ? [] : date(groups["alone"]);
  });
}

const startOfDay = (at: bigint): bigint => at - (at % DAY_US);
/** Monday is 0: 1 January 1970 was a Thursday. */
const weekdayOf = (day: bigint): number => Number((day / DAY_US + 3n) % 7n);

/** That date in that month, or null when it has none. */
function dateIn(year: number, month: number, day: number): bigint | null {
  const at = new Date(Date.UTC(year, month - 1, day));
  const isReal = at.getUTCFullYear() === year && at.getUTCMonth() === month - 1 && at.getUTCDate() === day;
  return isReal ? BigInt(at.getTime()) * 1_000n : null;
}

/** When the day `named` starts: the first there is from `from` on, `today` being the day the words were said. */
function placed(named: Named, from: bigint, today: bigint): bigint | null {
  switch (named.by) {
    case "after":
      return today + BigInt(named.days) * DAY_US;
    case "next":
      return from;
    case "weekday": {
      if (named.of === "nextWeek") return today + BigInt(7 - weekdayOf(today) + named.weekday) * DAY_US;
      // « Vendredi prochain », said on a Wednesday: this week's for some, the next one's for others.
      if (named.of === "next" && named.weekday > weekdayOf(today)) return null;
      const first = named.of === "next" && from === today ? today + DAY_US : from;
      return first + BigInt((named.weekday - weekdayOf(first) + 7) % 7) * DAY_US;
    }
    case "date": {
      const isIts = (its: bigint | null) =>
        its !== null && (named.weekday === undefined || weekdayOf(its) === named.weekday) ? its : null;
      const first = new Date(Number(from / 1_000n));
      if (named.year !== undefined)
        return named.month === undefined ? null : isIts(dateIn(named.year, named.month, named.day));
      // This year's or the next one's, a leap day's two at most; or, with no month, the first month that has it.
      const [year, month] = [first.getUTCFullYear(), first.getUTCMonth() + 1];
      for (let step = 0; step < (named.month === undefined ? 3 : 2); step += 1) {
        const its =
          named.month === undefined
            ? dateIn(year + Math.floor((month - 1 + step) / 12), ((month - 1 + step) % 12) + 1, named.day)
            : dateIn(year + step, named.month, named.day);
        if (its !== null && its >= from) return isIts(its);
      }
      return null;
    }
  }
}

/** « Dans 5 h », « pendant 12 heures »: how long, and no time of the day. */
const LASTING = /\b(?:dans|pendant|sous|dure\w*|apres) (?:\d+ jours? (?:et )?)?\d+ ?(?:heures?|h)\b/gu;

/**
 * A time said: « 18 h », « 18h30 », « 18:30 », « 6 heures du soir », « samedi soir à 8 h », « midi ». Two different ones
 * are none; nor is « minuit », which may end a day or begin it, « 18 h et demie », or an evening's « 2 h ».
 */
export function timeIn(words: string): string | null {
  const text = plain(words).replaceAll(LASTING, " ");
  if (/\b(?:minuit|demie?|quart|moins)\b/u.test(text)) return null;
  const isAfternoon = /\bapres midi\b/u.test(text);
  const isEvening = /\bsoir\b/u.test(text);
  const times = new Set<string>();
  if (/\bmidi\b/u.test(text) && !isAfternoon) times.add("12:00");
  for (const [, hour = "", minute = "00"] of text.matchAll(
    /(?<![\p{L}\p{N}/])(\d{1,2}) ?(?:heures?|h)(?: ?([0-5]\d))?(?![\p{L}\p{N}])/gu,
  )) {
    const said = Number(hour);
    const isLate = said < 12 && (isEvening ? said >= 5 : isAfternoon && said >= 1 && said <= 6);
    if (said > 23 || (said <= 12 && (isEvening || isAfternoon) && !isLate)) return null;
    times.add(`${String(isLate ? said + 12 : said).padStart(2, "0")}:${minute}`);
  }
  const [only] = times;
  return times.size === 1 && only !== undefined ? only : null;
}

/** « Du 8 au 12 mars », « du 28 au 3 janvier »: the last `day` before the date `next` names, from `from` on. */
function leadingTo(next: Named, day: number, from: bigint, now: bigint): bigint | null {
  const until = placed(next, from, startOfDay(now));
  if (until === null) return null;
  const last = new Date(Number(until / 1_000n));
  for (const back of [0, 1, 2]) {
    const months = last.getUTCFullYear() * 12 + last.getUTCMonth() - back;
    const its = dateIn(Math.floor(months / 12), (months % 12) + 1, day);
    if (its !== null && its <= until) return its >= from ? its : null;
  }
  return null;
}

/** The days `words` name, in their order, each the first there is after the one before it; the first, from `from` on. */
export function daysIn(
  words: string,
  { now, from }: { readonly now: bigint; readonly from: bigint },
): readonly string[] {
  return placedIn(namedIn(words), now, from);
}

function placedIn(all: readonly Named[], now: bigint, from: bigint): readonly string[] {
  const found: bigint[] = [];
  for (const [at, named] of all.entries()) {
    const [before, next] = [found.at(-1), all[at + 1]];
    const after = before === undefined ? from : named.by === "next" ? before + DAY_US : before;
    const isMonthNext =
      named.by === "date" && named.month === undefined && next?.by === "date" && next.month !== undefined;
    const its = isMonthNext ? leadingTo(next, named.day, after, now) : placed(named, after, startOfDay(now));
    if (its === null) return [];
    // « Du 28 au 3 » goes on into the next month; « du 15 au 10 », by three weeks, is a slip.
    const isLeap = named.by === "date" && named.month === undefined && !isMonthNext && before !== undefined;
    if (isLeap && dayOf(its).slice(0, 7) !== dayOf(before).slice(0, 7) && its - before > 14n * DAY_US) return [];
    found.push(its);
  }
  return found.map(dayOf);
}

/** From when a plan's end may be, by its words: today when they say an hour still ahead, or the next day. */
export function endsFrom(words: string, now: bigint): bigint {
  const time = timeIn(words);
  const today = startOfDay(now);
  if (time === null) return today + DAY_US;
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return today + BigInt(hour * 60 + minute) * 60_000_000n > now ? today : today + DAY_US;
}

/**
 * The days to collect that `words` name, the plan ending on `ends` (« 2026-12-05 », null when it isn't sure of it,
 * undefined when nobody said it): each is after the end. What only comes after it by a leap nobody said is none: « le 8 »
 * of a plan that ends on the 10th, a Friday of one that ends on a Friday, « le lendemain » of no day.
 */
export function collectedIn(words: string, ends: string | null | undefined, now: bigint): readonly string[] {
  const tomorrow = startOfDay(now) + DAY_US;
  const all = namedIn(words);
  const [first] = all;
  if (first === undefined) return [];
  const isPlain = first.by === "after" || (first.by === "date" && first.year !== undefined);
  if (typeof ends !== "string") {
    return first.by === "next" || (ends === null && !isPlain) ? [] : placedIn(all, now, tomorrow);
  }
  const end = BigInt(Date.parse(`${ends}T00:00:00Z`)) * 1_000n;
  if (first.by === "weekday" && first.weekday === weekdayOf(end)) return [];
  const days = placedIn(all, now, end + DAY_US);
  return first.by === "date" && placedIn(all, now, tomorrow)[0] !== days[0] ? [] : days;
}
