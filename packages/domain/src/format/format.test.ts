// The formatter's tests (docs/plans/stage-0-format.md, "Tests first"): amounts as T48 writes them,
// dates in branch time as T4 and ux §23 write them, with the server's clock passed in (T1).
import { runInNewContext } from "node:vm";

import { describe, expect, it } from "vitest";

import {
  BRANCH_TIME_ZONE,
  formatAmount,
  formatAmountShort,
  formatConfirmedAt,
  formatDateTime,
  formatDay,
  formatDayTime,
  formatFullDateTime,
  formatTime,
  spokenAmount,
} from "./index.ts";

const NNBSP = "\u202F";
const NBSP = "\u00A0";
const NOW = "2026-12-02T08:40:00Z"; // The fixtures' today: Wednesday 2 December 2026 in Ouagadougou.

/**
 * A date as the formatter writes it: a no-break space between the day and its month, the month and
 * its year, and the hour and its "h", so none of them part at a line end (ux §22).
 */
const fr = (text: string): string =>
  text.replace(/(\d|er) (?=(?!à )\p{Ll})/gu, `$1${NBSP}`).replace(/(\p{Ll}) (?=\d{4}\b)/gu, `$1${NBSP}`);

/** The text with its no-break spaces made visible, so a failure shows which space is wrong. */
const shown = (text: string): string => text.replaceAll(NNBSP, "⍽").replaceAll(NBSP, "°");

describe("formatAmount", () => {
  it("writes whole francs in groups of three, with F CFA kept beside the figure (T48)", () => {
    expect(shown(formatAmount(0))).toBe("0°F°CFA");
    expect(shown(formatAmount(999))).toBe("999°F°CFA");
    expect(shown(formatAmount(1000))).toBe("1⍽000°F°CFA");
    expect(shown(formatAmount(15000))).toBe("15⍽000°F°CFA");
    expect(shown(formatAmount(110000))).toBe("110⍽000°F°CFA");
    expect(shown(formatAmount(1000000))).toBe("1⍽000⍽000°F°CFA");
    expect(formatAmount(15000)).toBe(`15${NNBSP}000${NBSP}F${NBSP}CFA`);
  });

  it("reads back to the same number for every amount up to 100 000 and around each power of ten", () => {
    const values: number[] = [];
    for (let n = 0; n <= 100_000; n++) values.push(n);
    for (let power = 10; power <= 1e15; power *= 10) values.push(power - 1, power, power + 1);
    values.push(Number.MAX_SAFE_INTEGER);
    for (const n of values) {
      const text = formatAmount(n);
      const figure = text.slice(0, -`${NBSP}F${NBSP}CFA`.length);
      expect(figure.split(NNBSP).every((group, i) => (i === 0 ? /^[1-9]\d{0,2}$|^0$/u : /^\d{3}$/u).test(group))).toBe(
        true,
      );
      expect(Number(figure.replaceAll(NNBSP, ""))).toBe(n);
    }
  });

  it("refuses anything but a whole, non-negative, safe number of francs (T38)", () => {
    for (const bad of [-1, 0.5, 1500.25, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => formatAmount(bad), String(bad)).toThrow(RangeError);
      expect(() => formatAmountShort(bad), String(bad)).toThrow(RangeError);
      expect(() => spokenAmount(bad), String(bad)).toThrow(RangeError);
    }
  });
});

describe("formatAmountShort", () => {
  it('writes the renders\' short form, "13 500 F"', () => {
    expect(shown(formatAmountShort(13500))).toBe("13⍽500°F");
    expect(shown(formatAmountShort(0))).toBe("0°F");
  });
});

describe("spokenAmount", () => {
  it('gives a screen reader one figure and "francs CFA" in words (ux §22)', () => {
    expect(spokenAmount(13500)).toBe("13500 francs CFA");
    expect(spokenAmount(1)).toBe("1 franc CFA");
    expect(spokenAmount(0)).toBe("0 franc CFA");
    expect(spokenAmount(1000000)).toBe("1000000 francs CFA");
  });
});

describe("formatDateTime", () => {
  it("writes the day and the hour in branch time (T4; ux §23)", () => {
    expect(BRANCH_TIME_ZONE).toBe("Africa/Ouagadougou");
    // One date spelled out character by character, independent of fr().
    expect(formatDateTime("2026-12-04T18:00:00Z", { now: NOW })).toBe("4\u00A0décembre à 18\u00A0h");
    expect(formatFullDateTime("2027-01-01T00:05:00Z")).toBe("vendredi 1er\u00A0janvier\u00A02027 à 00:05");
    expect(formatDateTime("2026-12-04T18:00:00Z", { now: NOW })).toBe(fr("4 décembre à 18 h"));
    expect(formatDateTime("2026-12-05T08:00:00Z", { now: NOW })).toBe(fr("5 décembre à 8 h"));
    expect(formatDateTime("2026-12-02T08:40:00Z", { now: NOW })).toBe(fr("2 décembre à 08:40"));
    expect(formatDateTime("2026-12-04T18:02:00Z", { now: NOW })).toBe(fr("4 décembre à 18:02"));
    expect(formatDateTime("2026-12-07T23:59:00Z", { now: NOW })).toBe(fr("7 décembre à 23:59"));
  });

  it('writes midnight as "0 h" and the first of the month as "1er"', () => {
    expect(formatDateTime("2026-12-01T00:00:00Z", { now: NOW })).toBe(fr("1er décembre à 0 h"));
    expect(formatDateTime("2026-11-01T00:05:00Z", { now: NOW })).toBe(fr("1er novembre à 00:05"));
  });

  it("names every month", () => {
    const months = [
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
    ];
    months.forEach((month, i) => {
      const at = `2026-${String(i + 1).padStart(2, "0")}-15T10:00:00Z`;
      expect(formatDateTime(at, { now: NOW })).toBe(fr(`15 ${month} à 10 h`));
    });
  });

  it("adds the year only when it isn't the year of the server's today", () => {
    const lastMinute = "2026-12-31T23:59:00Z";
    expect(formatDateTime("2027-01-01T00:00:00Z", { now: lastMinute })).toBe(fr("1er janvier 2027 à 0 h"));
    expect(formatDateTime("2026-12-31T18:00:00Z", { now: "2027-01-01T00:00:00Z" })).toBe(fr("31 décembre 2026 à 18 h"));
    expect(formatDateTime("2026-12-31T18:00:00Z", { now: lastMinute })).toBe(fr("31 décembre à 18 h"));
  });

  it("drops the seconds and milliseconds rather than rounding, so a time never reads later than it is", () => {
    expect(formatDateTime("2026-12-04T17:59:59.999Z", { now: NOW })).toBe(fr("4 décembre à 17:59"));
    expect(formatDateTime("2026-12-04T18:00:59Z", { now: NOW })).toBe(fr("4 décembre à 18 h"));
    expect(formatDateTime("2026-12-04T18:00:00.5Z", { now: NOW })).toBe(fr("4 décembre à 18 h"));
  });

  it("takes a Date, and the server's today as a Date", () => {
    expect(formatDateTime(new Date("2026-12-04T18:00:00Z"), { now: new Date(NOW) })).toBe(fr("4 décembre à 18 h"));
  });

  it("refuses anything but a UTC instant (the contract's form) or a valid Date", () => {
    for (const bad of [
      "2026-12-04T18:00:00+01:00",
      "2026-12-04T18:00:00",
      "2026-12-04",
      "4 décembre",
      "2026-13-01T00:00:00Z",
      "2026-02-30T00:00:00Z",
      "2027-02-29T00:00:00Z",
      "2026-04-31T00:00:00Z",
      "2026-12-04T24:00:00Z",
      "2026-12-04T23:60:00Z",
      "2026-12-04T23:59:60Z",
      "2026-12-04T18:60:00Z",
      "2026-12-04T18:00:60Z",
      "2026-12-04T18:00:00.1234Z",
      "2026-12-04T18:00:00z",
      " 2026-12-04T18:00:00Z",
      "",
    ]) {
      expect(() => formatDateTime(bad, { now: NOW }), bad).toThrow(RangeError);
      expect(() => formatDateTime(NOW, { now: bad }), bad).toThrow(RangeError);
      expect(() => formatFullDateTime(bad), bad).toThrow(RangeError);
    }
    expect(() => formatDateTime(new Date(Number.NaN), { now: NOW })).toThrow(RangeError);
    expect(formatDateTime("2028-02-29T12:00:00Z", { now: NOW })).toBe(fr("29 février 2028 à 12 h"));
  });

  it("takes a Date from another realm too", () => {
    const foreign = runInNewContext('new Date("2026-12-04T18:00:00Z")') as Date;
    expect(foreign instanceof Date).toBe(false);
    expect(formatDateTime(foreign, { now: NOW })).toBe(fr("4 décembre à 18 h"));
  });

  it("agrees with the time-zone data Node ships for Africa/Ouagadougou, from 1990 to 2040", () => {
    // An independent check of the day, month, year, weekday, hour and minute: Intl is used here, in
    // the Node test only, never in the formatter (docs/plans/stage-0-format.md).
    const parts = new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Africa/Ouagadougou",
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "numeric",
      minute: "numeric",
      hourCycle: "h23",
    });
    const step = (37 * 60 + 13) * 60 * 1000; // 37 h 13 min, so every hour and weekday comes round.
    let checked = 0;
    for (let ms = Date.UTC(1990, 0, 1); ms < Date.UTC(2040, 0, 1); ms += step) {
      const at = new Date(ms);
      const p = Object.fromEntries(parts.formatToParts(at).map((x) => [x.type, x.value]));
      const hour = Number(p.hour);
      const minute = Number(p.minute);
      const time =
        minute === 0 ? `${String(hour)}\u00A0h` : `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
      const day = p.day === "1" ? "1er" : String(p.day);
      expect(formatFullDateTime(at)).toBe(
        `${String(p.weekday)} ${day}\u00A0${String(p.month)}\u00A0${String(p.year)} à ${time}`,
      );
      checked++;
    }
    expect(checked).toBeGreaterThan(11_000);
  });
});

describe("formatConfirmedAt", () => {
  it("says today for a confirmation made on the server's branch day (ux §23)", () => {
    expect(formatConfirmedAt("2026-12-02T09:05:00Z", { now: "2026-12-02T09:30:00Z", start: true })).toBe(
      fr("Aujourd\u2019hui à 09:05"),
    );
    expect(formatConfirmedAt("2026-12-02T08:40:00Z", { now: NOW, start: false })).toBe(fr("aujourd\u2019hui à 08:40"));
    expect(formatConfirmedAt("2026-12-02T00:00:00Z", { now: "2026-12-02T23:59:59Z", start: true })).toBe(
      fr("Aujourd\u2019hui à 0 h"),
    );
  });

  it('gives the date for a confirmation made on another day, with "le" inside a sentence', () => {
    expect(formatConfirmedAt("2026-12-01T23:59:00Z", { now: "2026-12-02T00:00:00Z", start: true })).toBe(
      fr("1er décembre à 23:59"),
    );
    expect(formatConfirmedAt("2026-12-01T09:05:00Z", { now: NOW, start: false })).toBe(fr("le 1er décembre à 09:05"));
    expect(formatConfirmedAt("2025-12-31T09:05:00Z", { now: NOW, start: false })).toBe(
      fr("le 31 décembre 2025 à 09:05"),
    );
  });

  it("uses the specs' apostrophe", () => {
    expect(formatConfirmedAt(NOW, { now: NOW, start: true })).toContain("\u2019");
  });
});

describe("formatDayTime, formatDay and formatTime (a plan's dates, ux §11)", () => {
  it("write the weekday with the day and the hour, the day alone and the time alone", () => {
    const now = "2026-12-03T10:00:00Z";
    expect(formatDayTime("2026-12-04T18:00:00Z", { now })).toBe(fr("vendredi 4 décembre à 18 h"));
    expect(formatDayTime("2026-12-01T09:05:00Z", { now })).toBe(fr("mardi 1er décembre à 09:05"));
    expect(formatDay("2026-12-11T18:00:00Z", { now })).toBe(fr("11 décembre"));
    expect(formatDay("2026-12-01T00:00:00Z", { now })).toBe(fr("1er décembre"));
    expect(formatTime("2026-12-04T18:10:59Z")).toBe("18:10");
    expect(formatTime("2026-12-04T18:00:00Z")).toBe(fr("18 h"));
  });

  it("add the year only when it isn't the year of the server's today", () => {
    const now = "2026-12-31T23:59:59Z";
    expect(formatDayTime("2027-01-02T18:00:00Z", { now })).toBe(fr("samedi 2 janvier 2027 à 18 h"));
    expect(formatDay("2027-01-02T18:00:00Z", { now })).toBe(fr("2 janvier 2027"));
    expect(formatDay("2026-12-31T00:00:00Z", { now })).toBe(fr("31 décembre"));
  });
});

describe("formatFullDateTime", () => {
  it("writes the weekday, the date with its year and the time, for the detail view and assistive technology (T4)", () => {
    expect(formatFullDateTime(NOW)).toBe(fr("mercredi 2 décembre 2026 à 08:40"));
    expect(formatFullDateTime("2026-12-04T18:00:00Z")).toBe(fr("vendredi 4 décembre 2026 à 18 h"));
    const week = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
    week.forEach((weekday, i) => {
      const day = 30 + i; // Monday 30 November 2026 onwards.
      const at = day <= 30 ? `2026-11-${String(day)}T12:00:00Z` : `2026-12-0${String(day - 30)}T12:00:00Z`;
      expect(formatFullDateTime(at)).toMatch(new RegExp(`^${weekday} `, "u"));
    });
    expect(formatFullDateTime("2027-01-01T00:00:00Z")).toBe(fr("vendredi 1er janvier 2027 à 0 h"));
  });
});
