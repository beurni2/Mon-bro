// S14's switch rules (src/switches.ts): a pick as a button or a link sends it, the switches of a
// feature from the widest scope to the narrowest, what was in place before a change, a change's
// way back, where paid joins are on (T44), the words a merchant is searched by, and from Stage 2A
// the AI workflows, each switched for Mon Bro as a whole and off until turned on (ai §17; T69).
import { describe, expect, it } from "vitest";

import type { FeatureSwitchChangeBody, FeatureSwitchListBody } from "./api.ts";
import { t } from "./page-strings.ts";
import {
  AI_FEATURES,
  aiPick,
  aiSwitches,
  before,
  byFeature,
  FEATURES,
  findSwitch,
  flip,
  inPlace,
  inverseOf,
  isAi,
  isWidest,
  maySuspend,
  mayTurn,
  merchantQueryOf,
  paidJoinsOpen,
  pickFrom,
  pickOf,
  pickValue,
  type FeatureSwitch,
  type Pick,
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
  by: {},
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

  it("takes an AI workflow at the platform alone, and a market feature never there", () => {
    expect(pickOf("ai_voice:platform:platform:off")).toEqual({
      key: "ai_voice",
      scope: "platform",
      scopeId: "platform",
      enabled: false,
    });
    expect(pickOf(pickValue(aiPick("ai_embeddings", true)))).toEqual(aiPick("ai_embeddings", true));
    expect(pickOf("ai_voice:locality:loc_ouagadougou:off")).toBeNull();
    expect(pickOf("ai_voice:platform:loc_ouagadougou:off")).toBeNull();
    expect(pickOf("requests:platform:platform:on")).toBeNull();
    expect(pickOf("ai_chat:platform:platform:on")).toBeNull();
    expect(pickOf(pickValue(aiPick("ai_price_guidance", true)))).toEqual(aiPick("ai_price_guidance", true));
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

describe("the AI workflows", () => {
  it("are listed in Studio's order, each with its switch for Mon Bro, or none: then it's off", () => {
    const voice = { ...set("ai_voice", "platform", "platform", false, "Mon Bro"), version: 3 };
    const list = { items: [...LIST.items, voice, set("ai_request_guidance", "platform", "platform", true, "Mon Bro")] };
    const rows = aiSwitches(list);
    expect(rows.map((row) => row.key)).toEqual([
      "ai_request_guidance",
      "ai_price_guidance",
      "ai_merchant_guidance",
      "ai_voice",
      "ai_embeddings",
    ]);
    expect(rows.map((row) => row.item?.enabled ?? "none")).toEqual([true, "none", "none", false, "none"]);
    expect(rows[3]?.item).toBe(voice);
    expect(aiSwitches({ items: [] }).every((row) => row.item === null)).toBe(true);
  });

  it("are told from the market's features, and never listed among them", () => {
    for (const key of AI_FEATURES) expect(isAi(key)).toBe(true);
    for (const key of FEATURES) expect(isAi(key)).toBe(false);
    const list = { items: [set("ai_voice", "platform", "platform", true, "Mon Bro")] };
    expect(byFeature(list).flatMap((feature) => feature.switches)).toEqual([]);
  });

  it("say of Le Prix du Jour's guidance what stops and what stays (ai §8.1; T66, T69)", () => {
    expect(t("switches.feature.ai_price_guidance")).toBe("Guidage du Prix du Jour");
    expect(t("switches.preview.stops.ai_price_guidance")).toBe(
      "Les acheteurs ne pourront plus chercher un prix en décrivant le produit avec leurs mots ou au micro.",
    );
    expect(t("switches.preview.stays.ai_price_guidance")).toBe(
      "Les acheteurs cherchent toujours un produit au clavier, par mots-clés, et voient les mêmes prix.",
    );
  });

  it("are closed at the platform where no switch is set, as a market feature at a locality", () => {
    expect(isWidest("platform")).toBe(true);
    expect(isWidest("locality")).toBe(true);
    expect(isWidest("zone")).toBe(false);
    expect(isWidest("branch")).toBe(false);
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

describe("the switch that may suspend a shop", () => {
  const off = (key: FeatureSwitch["key"], scope: "merchant" | "branch", id: string) => set(key, scope, id, false);
  const three = [
    off("daily_prices", "branch", "br_wend"),
    off("buying_plans", "merchant", "mer_wend"),
    off("offer_plans", "merchant", "mer_wend"),
  ];
  const pick = (over: Partial<Pick> = {}): Pick => ({
    key: "requests",
    scope: "branch",
    scopeId: "br_wend",
    enabled: false,
    ...over,
  });

  it("is the last of the five, whichever of the shop's two scopes the others are off at, and either way", () => {
    const four = { items: [...LIST.items, ...three, off("paid_joins", "branch", "br_wend")] };
    expect(maySuspend(four, pick())).toBe(true);
    expect(maySuspend(four, pick({ enabled: true }))).toBe(true);
    expect(maySuspend(four, pick({ scope: "merchant", scopeId: "mer_wend" }))).toBe(true);
  });

  it("isn't one of fewer: a zone's or a locality's closing isn't a suspension, nor is another branch's", () => {
    // Paid joins are off at Ouagadougou alone.
    expect(maySuspend({ items: [...LIST.items, ...three] }, pick())).toBe(false);
    expect(maySuspend({ items: [...three, off("paid_joins", "branch", "br_other")] }, pick())).toBe(false);
    expect(maySuspend({ items: [...three, set("paid_joins", "merchant", "mer_wend", true)] }, pick())).toBe(false);
  });

  it("isn't when the others are off at two shops, none of which has them all", () => {
    const apart = [
      off("daily_prices", "merchant", "mer_wend"),
      off("buying_plans", "merchant", "mer_wend"),
      off("offer_plans", "merchant", "mer_awa"),
      off("paid_joins", "merchant", "mer_awa"),
    ];
    expect(maySuspend({ items: apart }, pick())).toBe(false);
    const branches = apart.map((item) => ({ ...item, scope: "branch" as const }));
    expect(maySuspend({ items: branches }, pick({ scope: "merchant", scopeId: "mer_other" }))).toBe(false);
  });

  it("may be any at a shop when the list couldn't be read, and still none at a zone", () => {
    expect(maySuspend(null, pick())).toBe(true);
    expect(maySuspend(null, pick({ scope: "zone", scopeId: "zone_pissy" }))).toBe(false);
    expect(maySuspend(null, aiPick("ai_voice", false))).toBe(false);
  });

  it("is never a locality's or a zone's, nor an AI workflow's", () => {
    const four = { items: [...three, off("paid_joins", "branch", "br_wend")] };
    expect(maySuspend(four, pick({ scope: "zone", scopeId: "zone_pissy" }))).toBe(false);
    expect(maySuspend(four, pick({ scope: "locality", scopeId: "loc_ouagadougou" }))).toBe(false);
    expect(maySuspend(four, aiPick("ai_voice", false))).toBe(false);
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

  it("for an AI workflow, is the opposite at the platform, but for a first version left off", () => {
    const ai = (over: Partial<FeatureSwitchChangeBody>) =>
      change({ key: "ai_voice", scope: "platform", scope_id: "platform", scope_name: "Mon Bro", ...over });
    expect(inverseOf(ai({ version: 1, enabled: true }))).toEqual(aiPick("ai_voice", false));
    expect(inverseOf(ai({ version: 2, enabled: false }))).toEqual(aiPick("ai_voice", true));
    // Off where none is set: a first version that turned it off changed nothing.
    expect(inverseOf(ai({ version: 1, enabled: false }))).toBeNull();
  });
});

describe("a change the environment lets be made", () => {
  const paid = (enabled: boolean) =>
    ({ key: "paid_joins", scope: "locality", scopeId: "loc_ouagadougou", enabled }) as const;

  it("is any on dev, and any left to the API when the environment isn't known", () => {
    for (const environment of ["dev", null]) {
      for (const pick of [paid(true), paid(false), aiPick("ai_voice", true), aiPick("ai_voice", false)]) {
        expect(mayTurn(pick, environment)).toBe(true);
      }
    }
  });

  it("outside dev, is any but paid joins (T44) or the AI (FQ59) turned on", () => {
    expect(mayTurn(paid(true), "prod")).toBe(false);
    expect(mayTurn(aiPick("ai_voice", true), "prod")).toBe(false);
    expect(mayTurn(paid(false), "prod")).toBe(true);
    expect(mayTurn(aiPick("ai_voice", false), "prod")).toBe(true);
    expect(mayTurn({ ...paid(true), key: "daily_prices" }, "prod")).toBe(true);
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
