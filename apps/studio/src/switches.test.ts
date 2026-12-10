// S14's switch rules (src/switches.ts): a pick as a button or a link sends it, the switches of a
// feature from the widest scope to the narrowest, what was in place before a change, a change's
// way back, where paid joins are on (T44), and the words a merchant is searched by.
import { describe, expect, it } from "vitest";

import type { FeatureSwitchChangeBody, FeatureSwitchListBody } from "./api.ts";
import {
  before,
  byFeature,
  FEATURES,
  findSwitch,
  flip,
  inPlace,
  inverseOf,
  merchantQueryOf,
  paidJoinsOpen,
  pickFrom,
  pickOf,
  pickValue,
  type FeatureSwitch,
} from "./switches.ts";

const set = (
  key: FeatureSwitch["key"],
  scope: FeatureSwitch["scope"],
  id: string,
  enabled: boolean,
  name = id,
): FeatureSwitch => ({
  key,
  scope,
  scope_id: id,
  scope_name: name,
  enabled,
  version: 2,
  changed_at: "2026-11-28T17:00:00Z",
});

const LIST: FeatureSwitchListBody = {
  items: [
    set("offer_plans", "zone", "zone_pissy", false, "Pissy"),
    set("requests", "branch", "br_wend", false, "Alimentation Wend"),
    set("requests", "locality", "loc_ouagadougou", true, "Ouagadougou"),
    set("offer_plans", "locality", "loc_ouagadougou", true, "Ouagadougou"),
    set("paid_joins", "locality", "loc_ouagadougou", false, "Ouagadougou"),
    set("requests", "zone", "zone_pissy", true, "Pissy"),
  ],
};

const change = (over: Partial<FeatureSwitchChangeBody>): FeatureSwitchChangeBody => ({
  id: "fsc_1",
  key: "daily_prices",
  scope: "locality",
  scope_id: "loc_ouagadougou",
  scope_name: "Ouagadougou",
  enabled: false,
  reason: "Pause",
  by: { user_id: "usr_1" },
  version: 3,
  effective_at: "2026-12-02T09:05:00Z",
  ...over,
});

describe("a pick", () => {
  it("reads back what pickValue writes", () => {
    const pick = { key: "daily_prices", scope: "zone", scopeId: "zone_pissy", enabled: true } as const;
    expect(pickValue(pick)).toBe("daily_prices:zone:zone_pissy:on");
    expect(pickOf(pickValue(pick))).toEqual(pick);
    expect(pickOf("paid_joins:locality:loc_ouagadougou:off")).toEqual({
      key: "paid_joins",
      scope: "locality",
      scopeId: "loc_ouagadougou",
      enabled: false,
    });
  });

  it("is refused for a feature or a scope the contract doesn't name, or anything malformed", () => {
    expect(pickOf("refunds:locality:loc_ouagadougou:on")).toBeNull();
    expect(pickOf("requests:market:loc_ouagadougou:on")).toBeNull();
    expect(pickOf("requests:locality:loc_ouagadougou:yes")).toBeNull();
    expect(pickOf("requests:locality:loc ouagadougou:on")).toBeNull();
    expect(pickOf(`requests:locality:${"x".repeat(65)}:on`)).toBeNull();
    expect(pickOf("requests:locality::on")).toBeNull();
    expect(pickOf("")).toBeNull();
    expect(pickOf(null)).toBeNull();
    expect(pickOf(undefined)).toBeNull();
  });

  it("comes from a preview as from a pick", () => {
    const pick = { key: "requests", scope: "zone", scopeId: "zone_pissy", enabled: false } as const;
    expect(pickFrom(pick)).toBe(pick);
    expect(
      pickFrom({
        preview_id: "fsp_1",
        key: "requests",
        scope: "zone",
        scope_id: "zone_pissy",
        scope_name: "Pissy",
        enabled: false,
        expires_at: "2026-12-02T09:10:00Z",
        server_time: "2026-12-02T09:05:00Z",
      }),
    ).toEqual(pick);
  });
});

describe("the switches by feature", () => {
  it("lists every feature in Studio's order, each from the widest scope to the narrowest", () => {
    const features = byFeature(LIST);
    expect(features.map((feature) => feature.key)).toEqual(FEATURES);
    const requests = features.find((feature) => feature.key === "requests")?.switches ?? [];
    expect(requests.map((item) => item.scope)).toEqual(["locality", "zone", "branch"]);
    const offers = features.find((feature) => feature.key === "offer_plans")?.switches ?? [];
    expect(offers.map((item) => item.scope)).toEqual(["locality", "zone"]);
    expect(features.find((feature) => feature.key === "daily_prices")?.switches).toEqual([]);
  });

  it("keeps the API's order within a scope", () => {
    const list = { items: [set("requests", "zone", "zone_b", true), set("requests", "zone", "zone_a", true)] };
    const zones = byFeature(list).find((feature) => feature.key === "requests")?.switches ?? [];
    expect(zones.map((item) => item.scope_id)).toEqual(["zone_b", "zone_a"]);
  });
});

describe("a switch before a change", () => {
  it("is the switch set at that scope, or none, when only wider ones decide", () => {
    const off = { key: "offer_plans", scope: "zone", scopeId: "zone_pissy", enabled: true } as const;
    expect(findSwitch(LIST, off)?.enabled).toBe(false);
    expect(before(LIST, off)).toBe(false);
    expect(inPlace(LIST, off)).toBe(false);
    expect(inPlace(LIST, { ...off, enabled: false })).toBe(true);
    const unset = { key: "daily_prices", scope: "zone", scopeId: "zone_pissy", enabled: false } as const;
    expect(findSwitch(LIST, unset)).toBeNull();
    expect(before(LIST, unset)).toBe("none");
    expect(inPlace(LIST, unset)).toBe(false);
  });

  it("offers its opposite", () => {
    expect(flip(set("requests", "branch", "br_wend", false))).toEqual({
      key: "requests",
      scope: "branch",
      scopeId: "br_wend",
      enabled: true,
    });
  });
});

describe("a change's way back", () => {
  it("is its opposite at the same scope", () => {
    expect(inverseOf(change({}))).toEqual({
      key: "daily_prices",
      scope: "locality",
      scopeId: "loc_ouagadougou",
      enabled: true,
    });
  });

  it("is the opposite of a first version that changed what having none meant", () => {
    // A locality with no switch is closed; a narrower scope with none closes nothing.
    expect(inverseOf(change({ version: 1, enabled: false, scope: "zone", scope_id: "zone_pissy" }))).toMatchObject({
      enabled: true,
    });
    expect(inverseOf(change({ version: 1, enabled: true }))).toMatchObject({ enabled: false });
  });

  it("is none for a first version that left its scope as having none did", () => {
    expect(inverseOf(change({ version: 1, enabled: false }))).toBeNull();
    expect(inverseOf(change({ version: 1, enabled: true, scope: "branch", scope_id: "br_wend" }))).toBeNull();
  });
});

describe("paid joins", () => {
  it("are on only where a locality's switch turns them on", () => {
    expect(paidJoinsOpen(LIST)).toEqual([]);
    const list = {
      items: [
        ...LIST.items,
        set("paid_joins", "locality", "loc_bobo", true, "Bobo-Dioulasso"),
        set("paid_joins", "zone", "zone_pissy", true, "Pissy"),
      ],
    };
    expect(paidJoinsOpen(list)).toEqual(["Bobo-Dioulasso"]);
  });
});

describe("the words a merchant is searched by", () => {
  it("are the page's words trimmed, 1 to 80 characters as the contract takes them", () => {
    expect(merchantQueryOf("  awa ")).toBe("awa");
    expect(merchantQueryOf("a".repeat(80))).toBe("a".repeat(80));
  });

  it("search nothing when there are none, too many, or several", () => {
    expect(merchantQueryOf(undefined)).toBeNull();
    expect(merchantQueryOf(null)).toBeNull();
    expect(merchantQueryOf("")).toBeNull();
    expect(merchantQueryOf("   ")).toBeNull();
    expect(merchantQueryOf("a".repeat(81))).toBeNull();
    expect(merchantQueryOf(["awa", "wend"])).toBeNull();
  });
});
