// M20 / Horaires (F41): the week as cards of consecutive days with the same hours, each card's
// periods typed as M01 takes them, and the contract's periods back (docs/plans/stage-1-app-pro-storefront.md).
import type { Period } from "../src/api/pro.ts";
import { tp } from "../src/copy/index.ts";
import {
  daysTitle,
  groupsOf,
  hoursLines,
  mergeWeek,
  periodsFrom,
  sameWeek,
  splitGroup,
  type Group,
} from "../src/pro/hours.ts";

const weekdays = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"] as const;
const f41: Period[] = weekdays.map((day) => ({ day, opens: "08:00", closes: "18:00" }));

describe("the week's cards", () => {
  test("F41's week: Monday to Saturday in one card, Sunday closed in another", () => {
    expect(groupsOf(f41)).toEqual([
      { days: [...weekdays], closed: false, slots: [{ opens: "08:00", closes: "18:00" }] },
      { days: ["sunday"], closed: true, slots: [{ opens: "", closes: "" }] },
    ]);
    expect(daysTitle(["monday", "tuesday", "wednesday", "thursday", "friday", "saturday"])).toBe(
      tp("storefront.daysRange", { from: "Lundi", to: "samedi" }),
    );
    expect(daysTitle(["sunday"])).toBe("Dimanche");
  });

  test("a day with two periods stands apart, its periods in order; no hours at all is one closed week", () => {
    const hours: Period[] = [
      ...f41.filter((one) => one.day !== "saturday"),
      { day: "saturday", opens: "14:00", closes: "18:00" },
      { day: "saturday", opens: "08:00", closes: "12:00" },
    ];
    const groups = groupsOf(hours);
    expect(groups.map((group) => group.days.length)).toEqual([5, 1, 1]);
    expect(groups[1]?.slots).toEqual([
      { opens: "08:00", closes: "12:00" },
      { opens: "14:00", closes: "18:00" },
    ]);
    expect(groupsOf([])).toEqual([
      {
        days: ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"],
        closed: true,
        slots: [{ opens: "", closes: "" }],
      },
    ]);
  });

  test("splitting a card gives each of its days its own card with the same hours", () => {
    const split = splitGroup(groupsOf(f41), 0);
    expect(split).toHaveLength(7);
    expect(split[5]).toEqual({ days: ["saturday"], closed: false, slots: [{ opens: "08:00", closes: "18:00" }] });
  });
});

describe("back to the contract's periods", () => {
  test("each day of a card gets its periods, typed as M01 takes them; a closed card gives none", () => {
    const groups: Group[] = [
      {
        days: ["monday", "tuesday"],
        closed: false,
        slots: [
          { opens: "8 h", closes: "12h30" },
          { opens: "14", closes: "18 h" },
        ],
      },
      { days: ["wednesday"], closed: true, slots: [{ opens: "9", closes: "nonsense" }] },
    ];
    expect(periodsFrom(groups)).toEqual({
      periods: [
        { day: "monday", opens: "08:00", closes: "12:30" },
        { day: "monday", opens: "14:00", closes: "18:00" },
        { day: "tuesday", opens: "08:00", closes: "12:30" },
        { day: "tuesday", opens: "14:00", closes: "18:00" },
      ],
    });
  });

  test("an unreadable time, an end not after its start, and a second period before the first's end are refused on their field", () => {
    const groups: Group[] = [
      { days: ["monday"], closed: false, slots: [{ opens: "huit", closes: "18 h" }] },
      { days: ["tuesday"], closed: false, slots: [{ opens: "18 h", closes: "8 h" }] },
      {
        days: ["wednesday"],
        closed: false,
        slots: [
          { opens: "8 h", closes: "13 h" },
          { opens: "12 h", closes: "18 h" },
        ],
      },
      { days: ["thursday"], closed: false, slots: [{ opens: "", closes: "" }] },
    ];
    expect(periodsFrom(groups)).toEqual({
      errors: {
        "0.0.opens": tp("storefront.errors.time"),
        "1.0.closes": tp("storefront.errors.order"),
        "2.1.opens": tp("storefront.errors.overlap"),
        "3.0.opens": tp("storefront.errors.time"),
        "3.0.closes": tp("storefront.errors.time"),
      },
    });
  });

  test("a shop open until midnight says so; one that closes later is told to write midnight", () => {
    const closing = (closes: string, opens = "17 h") =>
      periodsFrom([{ days: ["friday"], closed: false, slots: [{ opens, closes }] }]);
    expect(closing("minuit")).toEqual({ periods: [{ day: "friday", opens: "17:00", closes: "23:59" }] });
    expect(closing("0 h")).toEqual(closing("minuit"));
    // All day.
    expect(closing("24 h", "0 h")).toEqual({ periods: [{ day: "friday", opens: "00:00", closes: "23:59" }] });
    expect(closing("minuit", "minuit")).toEqual(closing("24 h", "0 h"));
    for (const small of ["2 h", "5:59"])
      expect(closing(small)).toEqual({ errors: { "0.0.closes": tp("hours.afterMidnight") } });
    expect(closing("6 h")).toEqual({ errors: { "0.0.closes": tp("storefront.errors.order") } });
    // The hours after midnight are the day's first period.
    const night = [
      { opens: "0 h", closes: "2 h" },
      { opens: "17 h", closes: "minuit" },
    ];
    expect(periodsFrom([{ days: ["saturday"], closed: false, slots: night }])).toEqual({
      periods: [
        { day: "saturday", opens: "00:00", closes: "02:00" },
        { day: "saturday", opens: "17:00", closes: "23:59" },
      ],
    });
  });

  test("the cards read back from their own periods unchanged", () => {
    const groups = groupsOf(f41);
    const sent = periodsFrom(groups);
    expect("periods" in sent && groupsOf(sent.periods)).toEqual(groups);
  });
});

describe("the preview's lines (F42)", () => {
  test("a line for each run of days, FQ29's hours, closed days said so; no hours, no line", () => {
    const NBSP = " ";
    expect(hoursLines(f41)).toEqual([`Lundi–samedi · 8${NBSP}h–18${NBSP}h`, "Dimanche · fermé"]);
    expect(hoursLines([])).toEqual([]);
  });
});

describe("after a conflict (the review's fix)", () => {
  /** The cards as they'd be saved. */
  const saved = (groups: Group[]): Period[] => {
    const read = periodsFrom(groups);
    if ("errors" in read) throw new Error("hours to finish");
    return read.periods;
  };

  test("the days changed here keep what was typed; the others take the server's week", () => {
    const mine: Period[] = f41.map((one) => (one.day === "monday" ? { ...one, closes: "17:00" } : one));
    const theirs: Period[] = [
      ...f41.map((one) => (one.day === "tuesday" ? { ...one, opens: "09:00" } : one)),
      { day: "sunday", opens: "09:00", closes: "13:00" },
    ];
    const merged = saved(mergeWeek(f41, groupsOf(mine), theirs));
    expect(merged.filter((one) => one.day === "monday")).toEqual([{ day: "monday", opens: "08:00", closes: "17:00" }]);
    expect(merged.filter((one) => one.day === "tuesday")).toEqual([
      { day: "tuesday", opens: "09:00", closes: "18:00" },
    ]);
    expect(merged.filter((one) => one.day === "sunday")).toEqual([{ day: "sunday", opens: "09:00", closes: "13:00" }]);
    expect(merged).toHaveLength(7);
  });

  test("a day closed here stays closed; a day both changed keeps what was typed", () => {
    const mine = f41
      .filter((one) => one.day !== "saturday")
      .map((one) => (one.day === "friday" ? { ...one, closes: "16:00" } : one));
    const theirs = f41.map((one) => (one.day === "friday" ? { ...one, closes: "20:00" } : one));
    const merged = saved(mergeWeek(f41, groupsOf(mine), theirs));
    expect(merged.some((one) => one.day === "saturday")).toBe(false);
    expect(merged.filter((one) => one.day === "friday")).toEqual([{ day: "friday", opens: "08:00", closes: "16:00" }]);
  });

  test("a time not finished stays as typed, on its days alone; the others take the server's week", () => {
    const typed: Group[] = [
      { days: ["monday"], closed: false, slots: [{ opens: "8 h", closes: "" }] },
      { days: ["tuesday"], closed: false, slots: [{ opens: "8 h", closes: "18 h" }] },
      ...groupsOf(f41.filter((one) => one.day !== "monday" && one.day !== "tuesday")).slice(1),
    ];
    const theirs = f41.map((one) => (one.day === "tuesday" ? { ...one, opens: "09:00" } : one));
    expect(mergeWeek(f41, typed, theirs)).toEqual([
      { days: ["monday"], closed: false, slots: [{ opens: "8 h", closes: "" }] },
      { days: ["tuesday"], closed: false, slots: [{ opens: "09:00", closes: "18:00" }] },
      {
        days: ["wednesday", "thursday", "friday", "saturday"],
        closed: false,
        slots: [{ opens: "08:00", closes: "18:00" }],
      },
      { days: ["sunday"], closed: true, slots: [{ opens: "", closes: "" }] },
    ]);
  });

  test("the same week in any order is the same; a period moved is not", () => {
    expect(sameWeek(f41, [...f41].reverse())).toBe(true);
    expect(
      sameWeek(
        f41,
        f41.map((one) => (one.day === "monday" ? { ...one, opens: "08:30" } : one)),
      ),
    ).toBe(false);
    expect(sameWeek([], [])).toBe(true);
  });
});
