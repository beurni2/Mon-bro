// The Plans d'offre as Mon Bro reads them, in the contract, part 3 (docs/plans/stage-6-contract.md section 3): what Studio
// reads and never reads, which figures add up, and that a decision says why. The rules every operation follows are in
// contract.test.ts. Sources: spec §12, §13, §19, §33; ux §20; T7, T9, T13, T22, T31, T36, T37, T54; FQ135, FQ140 to FQ143.
import Schema from "typebox/schema";
import { describe, expect, it } from "vitest";

import { apart, datesAgree, pricesAgree } from "./campaign-examples.testing.ts";
import type { JsonObject } from "./document.ts";
import { enumOf, fieldsOf, objects, values } from "./examples.testing.ts";
import type { Operation } from "./operation.ts";
import { OPERATIONS } from "./operations/index.ts";
import { STUDIO_CAMPAIGN_OPERATIONS } from "./operations/studio-campaigns.ts";
import { StudioCampaignDecision } from "./schemas/studio-campaigns.ts";

const IDS = STUDIO_CAMPAIGN_OPERATIONS.map((op) => op.id);
const RUNNING = ["scheduled", "open", "verifying"];
const operation = (id: string) => OPERATIONS.find((op) => op.id === id) as Operation;
const num = (row: JsonObject, field: string) => row[field] as number;
const cards = () => objects(IDS, "being_paid", "late", "places");
const pages = () => objects(IDS, "stock", "decisions", "tiers");

describe("who reads a plan in Studio (S06; T7, T9, T13)", () => {
  it("lets the three roles read it and administration alone decide", () => {
    expect(IDS).toEqual(["listStudioCampaigns", "getStudioCampaign", "decideStudioCampaign"]);
    expect(IDS.map((id) => operation(id).studioRoles)).toEqual([
      ["admin", "support", "finance"],
      ["admin", "support", "finance"],
      ["admin"],
    ]);
  });

  it("names nobody who takes part, no phone, no payment and no reference: the operator alone has a name", () => {
    const fields = [...new Set(STUDIO_CAMPAIGN_OPERATIONS.flatMap(fieldsOf))].sort();
    expect(fields.length).toBeGreaterThan(80);
    expect(
      fields.filter((field) => /\.\w*(?:user|phone|network|suffix|payment|participation|reference)/u.test(field)),
    ).toEqual(["Operator.user_id"]);
    expect(fields.filter((field) => field.endsWith("name"))).toEqual([
      "BranchRef.name",
      "Operator.display_name",
      "ZoneRef.name",
    ]);
  });

  it("gives the plan's page by these fields alone: whoever adds one adds it here on purpose", () => {
    const own = (id: string, schema: string) =>
      fieldsOf(operation(id))
        .filter((field) => field.startsWith(`${schema}.`))
        .map((field) => field.slice(schema.length + 1));
    const line = [
      ...["id", "state", "simulated", "currency", "product", "confirmed", "being_paid", "free", "places", "minimum"],
      ...[
        "max_each",
        "provisional_xof",
        "maximum_xof",
        "starting_xof",
        "final_xof",
        "opens_at",
        "stops",
        "closes_at",
        "branch",
        "late",
      ],
      "cancelled_at",
    ];
    const page = [
      ...["published_at", "warranty_months", "tiers", "upfront", "cancel_before", "pickup", "next"],
      ...["result_expected_at", "stock", "close", "pickups", "if_cancelled", "back_xof", "back_buyers", "cancelled"],
      ...["decisions"],
      ...["unsettled", "left_late", "your_part"],
      ...["at", "by", "act", "reason", "server_time"],
      // The Plans d'achat it answers, by what they want: never who wants it (ADR-111).
      ...["answers", "buying_plan_id", "title"],
    ];
    expect(own("listStudioCampaigns", "StudioCampaignSummary")).toEqual([...line].sort());
    expect(own("getStudioCampaign", "StudioCampaign")).toEqual([...line, ...page].sort());
    expect(own("getStudioCampaign", "StudioCampaignStock")).toEqual(["given_back", "kept", "short", "sold"]);
    expect(own("getStudioCampaign", "StudioCampaignClose")).toEqual([
      "decided_at",
      "listed",
      "not_counted",
      "places",
      "reason",
      "to_check",
    ]);
    expect(own("getStudioCampaign", "StudioCampaignPickups")).toEqual([
      "ended",
      "handed_over",
      "late",
      "not_supplied",
      "on_hold",
      "to_hand_over",
    ]);
    expect(own("getStudioCampaign", "CampaignIfCancelled")).toEqual(["back_xof", "buyers", "pieces"]);
    // What it shares with a shop's and a buyer's page is pinned in branch-campaigns.test.ts and campaigns.test.ts; a new
    // object about a plan is added here on purpose too.
    const objectsOfPlan = new Set(
      fieldsOf(operation("getStudioCampaign"))
        .map((field) => field.split(".")[0] as string)
        .filter((schema) => schema.includes("Campaign")),
    );
    const shared = ["CampaignNext", "CampaignPickup", "CampaignProduct", "CampaignTier", "CampaignUpfront"];
    const pinned = ["StudioCampaign", "StudioCampaignClose", "StudioCampaignPickups", "StudioCampaignStock"];
    expect([...objectsOfPlan].sort()).toEqual(["CampaignIfCancelled", ...shared, ...pinned]);
  });

  it("says why Mon Bro stopped or cancelled a plan to its shop, and to no buyer (A14)", () => {
    const shops = objects(["getBranchCampaign"], "stops", "tiers");
    // A plan stopped until its close still says so to its shop, whose places nobody could take any more.
    const stopped = shops.filter(({ value }) => "stopped" in value).map(({ value }) => value.state);
    expect(stopped.sort()).toEqual(["open", "successful"]);
    for (const { where, value } of shops)
      if (["scheduled", "open"].includes(value.state as string))
        expect("stopped" in value, where).toBe((value.stops as string[]).includes("stopped"));
    for (const { where, value } of objects(["getBranchCampaign", "cancelBranchCampaign"], "at", "by"))
      expect("reason" in value, where).toBe(value.by === "mon_bro");
    const buyers = ["listCampaigns", "getCampaign", "getMyCampaign", "listMyParticipations"].map(operation);
    expect(buyers.flatMap(fieldsOf).filter((field) => /\.(?:reason|stops|stopped|decisions)$/u.test(field))).toEqual(
      [],
    );
  });
});

describe("a plan's figures (T22, T31, T36, T37)", () => {
  it("shows every state and every decision", () => {
    expect([...new Set(cards().map(({ value }) => value.state))].sort()).toEqual(enumOf("CampaignState").sort());
    const acts = pages().flatMap(({ value }) => (value.decisions as JsonObject[]).map((decision) => decision.act));
    expect([...new Set(acts)].sort()).toEqual(enumOf("StudioCampaignAct").sort());
  });

  it("has its prices, its dates and its three numbers as its shop reads them", () => {
    expect(pages().length).toBeGreaterThan(12);
    for (const { where, value, now } of pages()) {
      pricesAgree(where, value);
      // Studio reads when it was decided with what was decided: in `close`.
      datesAgree(where, { ...value, ...(value.close as JsonObject | undefined) }, now);
      const published = value.published_at as string;
      expect(published <= (value.opens_at as string) && published <= now, where).toBe(true);
    }
    for (const { where, value } of cards()) {
      const total = num(value, "confirmed") + num(value, "being_paid") + num(value, "free");
      if (value.state === "scheduled" || value.state === "open") expect(total, where).toBe(value.places);
      else expect(total, where).toBeLessThanOrEqual(num(value, "places"));
    }
  });

  it("puts each piece in one place: kept, sold or given back, and moves none before the plan ends", () => {
    for (const { where, value } of pages()) {
      const stock = value.stock as JsonObject;
      expect(num(stock, "kept") + num(stock, "sold") + num(stock, "given_back"), where).toBe(value.places);
      const state = value.state as string;
      if (RUNNING.includes(state)) expect([stock.sold, stock.given_back], where).toEqual([0, 0]);
      if (state !== "successful") expect(stock.sold, where).toBe(0);
      expect(num(stock, "sold"), where).toBeLessThanOrEqual(num(value, "confirmed"));
      // What the stock lacks is said for as long as someone may still wait for a piece.
      const waiting = num((value.pickups as JsonObject | undefined) ?? { to_hand_over: 0 }, "to_hand_over");
      expect("short" in stock, where).toBe(RUNNING.includes(state) || waiting > 0);
      if (["scheduled", "open"].includes(state))
        expect(num(stock, "short") > 0, where).toBe((value.stops as string[]).includes("units_missing"));
    }
    // The pieces move after the decision, and one buyer's order may end before the purchase is made.
    const after = pages().filter(({ value }) => !RUNNING.includes(value.state as string));
    const kept = after.filter(({ value }) => num(value.stock as JsonObject, "kept") > 0);
    expect(kept.map(({ where }) => where)).toEqual(["decideStudioCampaign/cancelled"]);
    const fewer = after.filter(
      ({ value }) => value.state === "successful" && num(value.stock as JsonObject, "sold") < num(value, "confirmed"),
    );
    expect(fewer.map(({ where }) => where)).toEqual(["getStudioCampaign/fewer"]);
  });

  it("accounts for each place on the list at the close, and says how many payments are still asked for", () => {
    // The words a place on the list can end with: the others of ParticipationEnd come before the list, or after.
    const reasons = ["amount_mismatch", "dispute", "no_place", "not_confirmed", "payment_failed", "payment_taken_back"];
    const seen = new Set<string>();
    for (const { where, value } of pages()) {
      const state = value.state as string;
      const at = (value.cancelled as JsonObject | undefined)?.at as string | undefined;
      const ended = ["verifying", "successful", "unsuccessful"].includes(state);
      expect("close" in value, where).toBe(ended || (at !== undefined && at >= (value.closes_at as string)));
      if (!("close" in value)) continue;
      const close = value.close as JsonObject;
      const others = close.not_counted as JsonObject[];
      const possible = state === "cancelled" ? [...reasons, "plan_cancelled"] : reasons;
      for (const { reason } of others) {
        expect(possible, where).toContain(reason);
        if (state === "verifying") expect(reason, where).not.toBe("not_confirmed");
        seen.add(reason as string);
      }
      const sum = others.reduce((all, one) => all + num(one, "places"), 0);
      expect(num(value, "confirmed") + num(close, "to_check") + sum, where).toBe(close.listed);
      expect(num(close, "listed"), where).toBeLessThanOrEqual(num(value, "places"));
      expect(new Set(others.map((one) => one.reason)).size, where).toBe(others.length);
      expect(close.to_check, where).toBe(value.being_paid);
      expect("decided_at" in close, where).toBe(["successful", "unsuccessful"].includes(state));
      if (state !== "verifying") expect(close.to_check, where).toBe(0);
    }
    expect([...seen].sort()).toEqual(["not_confirmed", "payment_failed", "plan_cancelled"]);
  });

  it("calls late a decision that waits a minute past its hour, and nothing else (spec §33; FQ142)", () => {
    expect(cards().filter(({ value }) => value.late).length).toBeGreaterThan(1);
    for (const { where, value } of cards()) if (value.late) expect(value.state, where).toBe("verifying");
    for (const { where, value, now } of pages()) {
      const past = Date.parse(now) - Date.parse(value.result_expected_at as string);
      expect(value.late, where).toBe(value.state === "verifying" && past > 60_000);
    }
  });

  it("follows each purchase of a plan that succeeded", () => {
    const seen = { late: 0, on_hold: 0, not_supplied: 0, ended: 0 };
    for (const { where, value } of pages()) {
      expect("pickups" in value, where).toBe(value.state === "successful");
      if (!("pickups" in value)) continue;
      const pickups = value.pickups as JsonObject;
      for (const part of Object.keys(seen) as (keyof typeof seen)[]) seen[part] += num(pickups, part);
      const all = ["to_hand_over", "handed_over", "not_supplied", "ended"].reduce(
        (sum, one) => sum + num(pickups, one),
        0,
      );
      // One purchase for each buyer, whatever their pieces (ADR-095).
      apart(where, value, all, num(value, "confirmed"));
      for (const part of ["late", "on_hold"])
        expect(num(pickups, part), where).toBeLessThanOrEqual(num(pickups, "to_hand_over"));
    }
    for (const [part, buyers] of Object.entries(seen)) expect(buyers, part).toBeGreaterThan(0);
  });

  it("says what a cancellation gives back before it, and after it what goes back and who decided", () => {
    let fewer = 0;
    for (const { where, value } of pages()) {
      const all = num(value, "confirmed") * num(value.upfront as JsonObject, "amount_xof");
      const running = RUNNING.includes(value.state as string);
      const { buyers = 0, pieces = 0, back_xof: back = 0 } = (value.if_cancelled ?? {}) as Record<string, number>;
      apart(where, value, buyers, pieces);
      expect("if_cancelled" in value, where).toBe(running);
      // Between its close and its decision, one of those who count may have their money already (T36).
      if (value.state === "verifying") {
        expect(pieces, where).toBeLessThanOrEqual(num(value, "confirmed"));
        if (pieces < num(value, "confirmed")) fewer += 1;
      } else expect(pieces, where).toBe(running ? value.confirmed : 0);
      expect(back, where).toBe(pieces * num(value.upfront as JsonObject, "amount_xof"));
      expect(value.back_xof, where).toBe(
        ["unsuccessful", "cancelled"].includes(value.state as string) ? all : undefined,
      );
      expect("back_buyers" in value, where).toBe("back_xof" in value);
      if ("back_xof" in value) apart(where, value, num(value, "back_buyers"), num(value, "confirmed"));
      const last = (value.decisions as JsonObject[])[0];
      const byMonBro = (value.cancelled as JsonObject | undefined)?.by === "mon_bro";
      expect("cancelled" in value, where).toBe(value.state === "cancelled");
      expect(value.cancelled_at, where).toBe((value.cancelled as JsonObject | undefined)?.at);
      expect(last?.act === "cancel", where).toBe(byMonBro);
      if (["scheduled", "open"].includes(value.state as string))
        expect((value.stops as string[]).includes("stopped"), where).toBe(last?.act === "stop");
      const times = (value.decisions as JsonObject[]).map((decision) => decision.at as string);
      expect(times, where).toEqual([...times].sort().reverse());
    }
    expect(fewer).toBeGreaterThan(0);
  });

  it("says how many places the end of the plan hasn't settled yet, and only once it has ended (T42)", () => {
    const left = pages().map(({ where, value }) => {
      const ended = !RUNNING.includes(value.state as string) && value.state !== "verifying";
      expect("unsettled" in value, where).toBe(ended);
      const unsettled = (value.unsettled ?? 0) as number;
      expect(unsettled, where).toBeLessThanOrEqual(num(value, "places"));
      return unsettled;
    });
    expect(Math.max(...left)).toBeGreaterThan(0);
  });

  it("is on its line as on its page", () => {
    const lines = values("listStudioCampaigns").flatMap(({ value }) => value.items as JsonObject[]);
    expect(lines.length).toBeGreaterThan(4);
    for (const line of lines) {
      const same = pages().find(({ value }) => ["id", "state", "late"].every((field) => value[field] === line[field]));
      expect(same, JSON.stringify(line)).toBeDefined();
      for (const field of Object.keys(line)) expect(same?.value[field], field).toEqual(line[field]);
    }
  });
});

describe("a decision on a plan (FQ143)", () => {
  const takes = (body: unknown) => Schema.Compile(StudioCampaignDecision).Check(body);
  const seen = { buyers: 2, pieces: 3, back_xof: 9_000 };

  it("answers the plan as each of the three leaves it", () => {
    const answers = values("decideStudioCampaign").map(({ value }) => (value.decisions as JsonObject[])[0]?.act);
    expect(answers.sort()).toEqual(enumOf("StudioCampaignAct").sort());
  });

  it("always says why, and takes nothing else: no price, date or place (T36)", () => {
    for (const decision of enumOf("StudioCampaignAct")) {
      const its = decision === "cancel" ? { decision, seen } : { decision };
      expect(takes({ ...its, reason: "Nous vérifions la garantie." }), decision).toBe(true);
      expect(takes(its), decision).toBe(false);
      expect(takes({ ...its, reason: " " }), decision).toBe(false);
      expect(takes({ ...its, reason: "Nous vérifions.", places: 20 }), decision).toBe(false);
    }
    expect(takes({ decision: "close", reason: "Trop long." })).toBe(false);
  });

  it("says what was read that a cancellation would give back, and that of no other act (T54)", () => {
    const why = { reason: "Nous vérifions la garantie." };
    expect(takes({ decision: "cancel", ...why })).toBe(false);
    for (const [field] of Object.entries(seen)) {
      expect(takes({ decision: "cancel", ...why, seen: { ...seen, [field]: undefined } }), field).toBe(false);
      for (const wrong of [-1, 1.5, "3", null])
        expect(takes({ decision: "cancel", ...why, seen: { ...seen, [field]: wrong } }), field).toBe(false);
    }
    expect(takes({ decision: "cancel", ...why, seen: { ...seen, xof: 1 } })).toBe(false);
    for (const decision of ["stop", "resume"]) expect(takes({ decision, ...why, seen }), decision).toBe(false);
  });
});
