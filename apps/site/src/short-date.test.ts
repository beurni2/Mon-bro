// A plan's short dates (src/short-date.ts), as the app writes them.
import { describe, expect, it } from "vitest";

import { shortDay, shortDayTime, shortDays } from "./short-date.ts";

const plain = (words: string) => words.replace(/\u00A0/gu, " ");

describe("short dates", () => {
  it("says the day and its short month, and the hour as elsewhere (T4, T48)", () => {
    expect(shortDay("2027-01-01T20:00:00Z")).toBe("1er\u00A0janv.");
    expect(plain(shortDayTime("2027-01-01T20:00:00Z"))).toBe("1er janv. à 20 h");
    expect(plain(shortDayTime("2026-12-04T18:10:00Z"))).toBe("4 déc. à 18:10");
    const months = Array.from({ length: 12 }, (_, at) =>
      plain(shortDay(`2026-${String(at + 1).padStart(2, "0")}-02T08:00:00Z`)),
    );
    expect(months).toEqual([
      ...["2 janv.", "2 févr.", "2 mars", "2 avril", "2 mai", "2 juin"],
      ...["2 juil.", "2 août", "2 sept.", "2 oct.", "2 nov.", "2 déc."],
    ]);
  });

  it("says a shared month once, both when they differ, and one day alone", () => {
    expect(shortDays("2027-01-02T08:00:00Z", "2027-01-05T18:00:00Z")).toEqual({ from: "2", until: "5\u00A0janv." });
    expect(shortDays("2026-12-30T08:00:00Z", "2027-01-03T18:00:00Z")).toEqual({
      from: "30\u00A0déc.",
      until: "3\u00A0janv.",
    });
    expect(shortDays("2027-03-02T08:00:00Z", "2027-03-02T18:00:00Z")).toBe("2\u00A0mars");
    // The same words a year apart are two days.
    expect(shortDays("2026-12-05T08:00:00Z", "2027-12-05T18:00:00Z")).toEqual({
      from: "5\u00A0déc.",
      until: "5\u00A0déc.",
    });
  });
});
