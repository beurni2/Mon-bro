// « Suivi » (src/follow.ts; S10, S12): its four dates counted from the API's time (T1), what the API is sent, and who
// follows a record.
import { describe, expect, it } from "vitest";

import { REASON_MAX } from "./command.ts";
import { followBody, lookAt, lookChoices, LOOKS, NOTHING_TYPED, pickFollowing, typedOf } from "./follow.ts";

const NBSP = "\u00a0";

describe("« Suivi »", () => {
  it("counts its four dates from the API's time, in the branches' time (T1)", () => {
    const at = (readAt: string) => LOOKS.map((look) => lookAt(look, readAt));
    expect(at("2026-12-05T10:07:31.250Z")).toEqual([
      "2026-12-05T14:07:00.000Z",
      "2026-12-06T09:00:00.000Z",
      "2026-12-07T09:00:00.000Z",
      "2026-12-12T09:00:00.000Z",
    ]);
    // Over midnight, a month and a year.
    expect(at("2026-12-31T23:30:00Z")).toEqual([
      "2027-01-01T03:30:00.000Z",
      "2027-01-01T09:00:00.000Z",
      "2027-01-02T09:00:00.000Z",
      "2027-01-07T09:00:00.000Z",
    ]);
    expect(lookChoices("2026-12-05T10:07:31Z").map(({ label, when }) => [label, when])).toEqual([
      ["Dans 4 heures", `5${NBSP}décembre à 14:07`],
      ["Demain", `6${NBSP}décembre à 9${NBSP}h`],
      ["Dans 2 jours", `7${NBSP}décembre à 9${NBSP}h`],
      ["Dans une semaine", `12${NBSP}décembre à 9${NBSP}h`],
    ]);
  });

  it("sends the date and the note, trimmed, or says what it lacks", () => {
    const readAt = "2026-12-05T10:00:00Z";
    const next_check_at = "2026-12-06T09:00:00.000Z";
    expect(followBody({ ...NOTHING_TYPED, look: "tomorrow" }, readAt)).toEqual({ body: { next_check_at } });
    expect(followBody({ ...NOTHING_TYPED, look: "tomorrow", note: " Vu avec eux. " }, readAt)).toEqual({
      body: { next_check_at, note: "Vu avec eux." },
    });
    expect(followBody({ ...NOTHING_TYPED, note: "x".repeat(REASON_MAX + 1) }, readAt)).toEqual({
      missing: ["look", "note"],
    });
    expect(typedOf({ reason: "x".repeat(5_000), look: "never", note: "" })).toEqual({
      reason: "x".repeat(REASON_MAX + 100),
      look: null,
      note: "",
    });
  });

  it("says who follows a record by their name alone, and when they look again", () => {
    expect(pickFollowing({})).toBeNull();
    expect(pickFollowing({ next_check_at: "2026-12-06T09:00:00Z" })).toBeNull();
    expect(pickFollowing({ assignee: { user_id: "usr_founder" } })).toEqual({ by: "", nextLookAt: null });
    expect(
      pickFollowing({ assignee: { user_id: "usr_f", display_name: "Fatou" }, next_check_at: "2026-12-06T09:00:00Z" }),
    ).toEqual({ by: "Fatou", nextLookAt: "2026-12-06T09:00:00Z" });
  });
});
