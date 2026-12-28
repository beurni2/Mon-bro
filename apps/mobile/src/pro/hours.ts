// M20 / Horaires (F41): the week as cards of consecutive days with the same hours ("Lundi à samedi"),
// each with one or two periods (the contract's two a day at most) or closed, and back to the
// contract's periods, one for each day and period (docs/plans/stage-1-app-pro-storefront.md). The
// times are typed as M01 takes them ("8 h", "08:30", "minuit"; `parseOpening`, `parseClosing`),
// checked here before anything is sent: each period's end after its start, a second period after the
// first one's end.
import type { Day, Period } from "../api/pro.ts";
import { tp } from "../copy/index.ts";
import { closesAfterMidnight, dayWord, parseClosing, parseOpening, timeWord, WEEK } from "./words.ts";

/** One period as typed in its two fields. */
export type Slot = { opens: string; closes: string };
/** A card: its days, in order, closed or with one or two periods. A closed card keeps one empty
 * period, shown when "Fermé" is unticked. */
export type Group = { days: Day[]; closed: boolean; slots: Slot[] };
/** A refusal by its field: "<card>.<period>.<opens|closes>". */
export type HoursErrors = Record<string, string>;

const EMPTY: Slot = { opens: "", closes: "" };

const dayPeriods = (hours: readonly Period[], day: Day): Slot[] =>
  hours
    .filter((one) => one.day === day)
    .sort((a, b) => a.opens.localeCompare(b.opens))
    .map((one) => ({ opens: one.opens, closes: one.closes }));

const sameSlots = (a: readonly Slot[], b: readonly Slot[]) =>
  a.length === b.length && a.every((slot, index) => slot.opens === b[index]?.opens && slot.closes === b[index].closes);

type DayHours = { closed: boolean; slots: Slot[] };

const dayHours = (hours: readonly Period[], day: Day): DayHours => {
  const slots = dayPeriods(hours, day);
  return slots.length === 0 ? { closed: true, slots: [{ ...EMPTY }] } : { closed: false, slots };
};

/** A week's cards, each day as `hoursOn` gives it: consecutive days with the same periods together. */
function cardsOf(hoursOn: (day: Day) => DayHours): Group[] {
  const groups: Group[] = [];
  for (const day of WEEK) {
    const { closed, slots } = hoursOn(day);
    const last = groups.at(-1);
    if (last && last.closed === closed && (closed || sameSlots(last.slots, slots))) last.days.push(day);
    else groups.push({ days: [day], closed, slots });
  }
  return groups;
}

/** The cards for a branch's hours, as F41 draws "Lundi à samedi" and "Dimanche". */
export const groupsOf = (hours: readonly Period[]): Group[] => cardsOf((day) => dayHours(hours, day));

/** "Régler chaque jour": the card at `index` becomes one card for each of its days, the same hours. */
export function splitGroup(groups: readonly Group[], index: number): Group[] {
  return groups.flatMap((group, at) =>
    at === index
      ? group.days.map((day) => ({
          days: [day],
          closed: group.closed,
          slots: group.slots.map((slot) => ({ ...slot })),
        }))
      : [group],
  );
}

/** A card's title: "Lundi à samedi", "Dimanche". */
export function daysTitle(days: readonly Day[]): string {
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return "";
  if (first === last) return dayWord(first);
  return tp("storefront.daysRange", { from: dayWord(first), to: tp(`days.${last}`) });
}

/** The contract's periods for the cards, or each field's refusal. */
export function periodsFrom(groups: readonly Group[]): { periods: Period[] } | { errors: HoursErrors } {
  const errors: HoursErrors = {};
  const byDay = new Map<Day, Period[]>();
  groups.forEach((group, at) => {
    if (group.closed) return;
    let previousEnd: string | null = null;
    group.slots.forEach((slot, index) => {
      const field = (name: keyof Slot) => `${String(at)}.${String(index)}.${name}`;
      const opens = parseOpening(slot.opens);
      const closes = parseClosing(slot.closes);
      if (opens === null) errors[field("opens")] = tp("storefront.errors.time");
      if (closes === null) errors[field("closes")] = tp("storefront.errors.time");
      if (opens === null || closes === null) return;
      if (closes <= opens) {
        errors[field("closes")] = tp(closesAfterMidnight(closes) ? "hours.afterMidnight" : "storefront.errors.order");
        return;
      }
      if (previousEnd !== null && opens < previousEnd) {
        errors[field("opens")] = tp("storefront.errors.overlap");
        return;
      }
      previousEnd = closes;
      for (const day of group.days) byDay.set(day, [...(byDay.get(day) ?? []), { day, opens, closes }]);
    });
  });
  if (Object.keys(errors).length > 0) return { errors };
  return { periods: WEEK.flatMap((day) => byDay.get(day) ?? []) };
}

/** The cards once the hours changed elsewhere: the days the person changed (against the week they
 * started from) keep what they typed, a time not finished included; every other day takes the week the
 * server holds now, so nobody else's change to another day is lost by the next save (T54). */
export function mergeWeek(base: readonly Period[], typed: readonly Group[], theirs: readonly Period[]): Group[] {
  return cardsOf((day) => {
    const card = typed.find((one) => one.days.includes(day));
    if (!card) return dayHours(theirs, day);
    const read = periodsFrom([{ ...card, days: [day] }]);
    if ("errors" in read) return { closed: false, slots: card.slots };
    const untouched = sameSlots(dayPeriods(read.periods, day), dayPeriods(base, day));
    return dayHours(untouched ? theirs : read.periods, day);
  });
}

/** Whether two weeks hold the same periods, in any order. */
export const sameWeek = (a: readonly Period[], b: readonly Period[]): boolean =>
  WEEK.every((day) => sameSlots(dayPeriods(a, day), dayPeriods(b, day)));

const capitalized = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The week for the public preview (F42): a line for each card, "Lundi–samedi · 8 h–18 h" (FQ29's
 * hours) or "Dimanche · fermé". No hours at all: no line. */
export function hoursLines(hours: readonly Period[]): string[] {
  if (hours.length === 0) return [];
  return groupsOf(hours).map((group) => {
    const first = group.days[0] ?? "monday";
    const last = group.days.at(-1) ?? first;
    const days = capitalized(
      first === last ? tp(`days.${first}`) : tp("hours.range", { from: tp(`days.${first}`), to: tp(`days.${last}`) }),
    );
    if (group.closed) return tp("storefront.closedRun", { days });
    const periods = group.slots
      .map((slot) => tp("hours.period", { opens: timeWord(slot.opens), closes: timeWord(slot.closes) }))
      .join(", ");
    return tp("hours.run", { days, periods });
  });
}
