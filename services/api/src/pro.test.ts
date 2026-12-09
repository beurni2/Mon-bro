// A branch's opening hours (the contract's OpeningHours: a day with no period is closed, a day can
// have two; docs/plans/stage-1-merchants.md, "Routes").
import { describe, expect, it } from "vitest";
import { checkedHours } from "./pro.ts";

const period = (day: "monday" | "tuesday" | "saturday", opens: string, closes: string) => ({ day, opens, closes });

describe("a branch's hours", () => {
  it("come back in week order, each day's periods by their opening", () => {
    expect(
      checkedHours([
        period("saturday", "09:00", "13:00"),
        period("monday", "15:00", "19:00"),
        period("monday", "08:00", "12:00"),
        period("tuesday", "08:00", "19:00"),
      ]),
    ).toEqual([
      period("monday", "08:00", "12:00"),
      period("monday", "15:00", "19:00"),
      period("tuesday", "08:00", "19:00"),
      period("saturday", "09:00", "13:00"),
    ]);
    expect(checkedHours([])).toEqual([]);
  });

  it("allow two periods a day that meet, but not one that closes before it opens, a third, or an overlap", () => {
    expect(checkedHours([period("monday", "08:00", "12:00"), period("monday", "12:00", "19:00")])).not.toBeNull();
    expect(checkedHours([period("monday", "12:00", "12:00")])).toBeNull();
    expect(checkedHours([period("monday", "19:00", "08:00")])).toBeNull();
    expect(
      checkedHours([
        period("monday", "07:00", "09:00"),
        period("monday", "10:00", "12:00"),
        period("monday", "15:00", "19:00"),
      ]),
    ).toBeNull();
    expect(checkedHours([period("monday", "08:00", "13:00"), period("monday", "12:00", "19:00")])).toBeNull();
    expect(checkedHours([period("monday", "08:00", "19:00"), period("monday", "08:00", "19:00")])).toBeNull();
  });
});
