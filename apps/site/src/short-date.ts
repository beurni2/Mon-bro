// A plan's short dates (the founder's redesign of 29 December 2026; T48): « 1er janv. à 20 h », « du 2 au
// 5 janv. », as the app writes them (apps/mobile/src/plans/planWords.ts). No year and no weekday: a screen
// reader hears the full date, and the plan's conditions say its last instant in full. The day is the branch's (T4), read from
// @monbro/domain's own words: only its month is shortened here.
import { formatDay, formatTime } from "@monbro/domain/format";

const SHORT: Readonly<Record<string, string>> = {
  janvier: "janv.",
  février: "févr.",
  juillet: "juil.",
  septembre: "sept.",
  octobre: "oct.",
  novembre: "nov.",
  décembre: "déc.",
};

/** The day's number and its short month: « 1er », « janv. ». */
function partsOf(at: string): readonly [day: string, month: string] {
  const [day = "", month = ""] = formatDay(at, { now: at }).split("\u00A0");
  return [day, SHORT[month] ?? month];
}

/** « 1er janv. » */
export const shortDay = (at: string): string => partsOf(at).join("\u00A0");

/** « 1er janv. à 20 h » */
export const shortDayTime = (at: string): string => `${shortDay(at)} à ${formatTime(at)}`;

/** Two days, the first without its month when both share it, or one day alone. */
export function shortDays(from: string, until: string): { readonly from: string; readonly until: string } | string {
  const last = shortDay(until);
  // The day in full, its year included, tells one day and one month from another year's.
  const [first, end] = [
    formatDay(from, { now: "2000-01-01T00:00:00Z" }),
    formatDay(until, { now: "2000-01-01T00:00:00Z" }),
  ];
  if (first === end) return last;
  const month = (day: string) => day.slice(day.indexOf("\u00A0"));
  return { from: month(first) === month(end) ? partsOf(from)[0] : shortDay(from), until: last };
}
