// S01's geography rules (src/geography.ts): the change each locality and zone offers (spec §2),
// a preview's time left on the API's clock (T1), the reason (ux §19) and the command's key (T54).
import { describe, expect, it } from "vitest";

import type { LocalityListBody } from "./api.ts";
import type { Press } from "./command.ts";
import {
  actionFor,
  cleanReason,
  digestOf,
  findTarget,
  keyFor,
  onLocality,
  opens,
  REASON_MAX,
  secondsLeft,
  targets,
} from "./geography.ts";

const LIST: LocalityListBody = {
  geography_version: 3,
  items: [
    {
      id: "loc_ouaga",
      name: "Ouagadougou",
      active: true,
      zones: [
        { id: "zon_gounghin", name: "Gounghin", active: true, branch_count: 2 },
        { id: "zon_ouaga2000", name: "Ouaga 2000", active: false, branch_count: 1 },
      ],
    },
    { id: "loc_bobo", name: "Bobo-Dioulasso", active: false, zones: [] },
  ],
};

describe("the change each locality and zone offers", () => {
  it("opens what's closed and closes what's open, a zone by archiving it", () => {
    expect(actionFor({ kind: "locality", active: true })).toBe("deactivate_locality");
    expect(actionFor({ kind: "locality", active: false })).toBe("activate_locality");
    expect(actionFor({ kind: "zone", active: true })).toBe("archive_zone");
    expect(actionFor({ kind: "zone", active: false })).toBe("activate_zone");
  });

  it("says which changes open and which concern a locality", () => {
    expect(["activate_locality", "activate_zone"].every((a) => opens(a as never))).toBe(true);
    expect(["deactivate_locality", "archive_zone"].some((a) => opens(a as never))).toBe(false);
    expect(onLocality("activate_locality") && onLocality("deactivate_locality")).toBe(true);
    expect(onLocality("archive_zone") || onLocality("activate_zone")).toBe(false);
  });

  it("names every locality, then its zones with their locality", () => {
    expect(targets(LIST).map((t) => [t.kind, t.name, t.locality, t.active])).toEqual([
      ["locality", "Ouagadougou", null, true],
      ["zone", "Gounghin", "Ouagadougou", true],
      ["zone", "Ouaga 2000", "Ouagadougou", false],
      ["locality", "Bobo-Dioulasso", null, false],
    ]);
    expect(findTarget(LIST, "zon_ouaga2000")?.name).toBe("Ouaga 2000");
    expect(findTarget(LIST, "zon_unknown")).toBeNull();
  });
});

describe("a preview's time left (T1)", () => {
  it("is measured on the API's clock, whatever this machine's date", () => {
    expect(secondsLeft({ expires_at: "2026-12-02T09:10:00Z", server_time: "2026-12-02T08:40:00Z" })).toBe(1800);
    // A server answering from another day than this machine's still gives 30 minutes.
    expect(secondsLeft({ expires_at: "2030-01-01T00:30:00Z", server_time: "2030-01-01T00:00:00Z" })).toBe(1800);
  });

  it("is never negative", () => {
    expect(secondsLeft({ expires_at: "2026-12-02T08:39:00Z", server_time: "2026-12-02T08:40:00Z" })).toBe(0);
  });
});

describe("the reason", () => {
  it("is trimmed, and required", () => {
    expect(cleanReason("  Ouverture de la zone de démonstration.  ")).toBe("Ouverture de la zone de démonstration.");
    expect(cleanReason("")).toBeNull();
    expect(cleanReason(" \n\t ")).toBeNull();
  });

  it("is refused past the contract's 500 characters", () => {
    expect(cleanReason("a".repeat(REASON_MAX))).toHaveLength(REASON_MAX);
    expect(cleanReason("a".repeat(REASON_MAX + 1))).toBeNull();
  });
});

describe("the command's Idempotency-Key (T54)", () => {
  const press: Press = { key: "key-new", again: false };

  it("is kept for the first send and for every retry of the same body", async () => {
    const digest = await digestOf({ preview_id: "gpv_1", reason: "Motif" });
    const first = await keyFor({ key: "key-1", sentFor: null }, digest, press);
    expect(first).toEqual({ key: "key-1", sentFor: digest });
    const again = await digestOf({ preview_id: "gpv_1", reason: "Motif" });
    expect(await keyFor(first, again, press)).toEqual({ key: "key-1", sentFor: digest });
  });

  it("is new once the body changed, so the API never sees one key with two bodies", async () => {
    const sent = { key: "key-1", sentFor: await digestOf({ preview_id: "gpv_1", reason: "Motif" }) };
    const edited = await digestOf({ preview_id: "gpv_1", reason: "Autre motif" });
    expect(await keyFor(sent, edited, press)).toEqual({ key: "key-new", sentFor: edited });
  });
});
