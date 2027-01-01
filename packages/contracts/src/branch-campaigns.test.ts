// A shop's Plans d'offre in the contract, part 2 (docs/plans/stage-6-api.md): what the shop reads and never reads, which
// states and amounts go together, and that every example adds up. The rules every operation follows are in contract.test.ts.
// Sources: spec §10, §12, §13, §18; ux §16; T9, T10, T13, T25, T31, T32, T36 to T39, T43; ADR-078; FQ135.
import Schema from "typebox/schema";
import { describe, expect, it } from "vitest";

import { apart, datesAgree, pricesAgree } from "./campaign-examples.testing.ts";
import type { JsonObject } from "./document.ts";
import { enumOf, fieldsOf, isObject, objects, schemas, values } from "./examples.testing.ts";
import { BRANCH_CAMPAIGN_OPERATIONS } from "./operations/branch-campaigns.ts";
import type { Operation } from "./operation.ts";
import { OPERATIONS } from "./operations/index.ts";
import { CampaignPreviewRequest } from "./schemas/branch-campaigns.ts";

const IDS = BRANCH_CAMPAIGN_OPERATIONS.map((op) => op.id);
const EVERY = OPERATIONS.map((op) => op.id);
const RUNNING = ["scheduled", "open", "verifying"];
const xof = (row: JsonObject, field: string) => row[field] as number;
const cards = () => objects(IDS, "being_paid", "free", "places");
const pages = () => objects(IDS, "being_paid", "tiers");
const previews = () => values("previewBranchCampaign");
/** Whatever carries what a plan adds to its purchase: a reservation, a purchase, or a line of either. */
const purchases = () =>
  objects(EVERY, "campaign", "state", "reference").flatMap(({ where, value }) =>
    isObject(value.campaign) && "paid_online_xof" in value.campaign ? [{ where, value, from: value.campaign }] : [],
  );

/** Those that say their last day of collection, as of their read. */
const plansPages = () =>
  objects(EVERY, "campaign", "state", "deadline").filter(
    ({ value }) => isObject(value.campaign) && "paid_online_xof" in value.campaign,
  );

describe("who reads a shop's plan (T9, T10, T13, T20)", () => {
  it("gives the shop its plan by these fields alone: whoever adds one adds it here on purpose (T9)", () => {
    const own = (id: string, schema: string) =>
      fieldsOf(OPERATIONS.find((op) => op.id === id) as Operation)
        .filter((field) => field.startsWith(`${schema}.`))
        .map((field) => field.slice(schema.length + 1));
    const card = [
      ...["id", "state", "simulated", "currency", "product", "confirmed", "being_paid", "free", "places", "minimum"],
      "max_each",
      ...["provisional_xof", "maximum_xof", "starting_xof", "final_xof", "opens_at", "stops", "closes_at"],
    ];
    const terms = ["warranty_months", "tiers", "upfront", "closes_at", "cancel_before", "pickup"];
    const page = [
      ...["registration_id", "next", "result_expected_at", "if_cancelled", "decided_at"],
      ...["back_xof", "back_buyers", "result", "stopped", "cancelled", "at", "by", "reason", "server_time"],
    ];
    const pinned: [operation: string, schema: string, fields: string[]][] = [
      ["listBranchCampaigns", "BranchCampaignSummary", card],
      ["getBranchCampaign", "BranchCampaign", [...card, ...terms, ...page]],
      ["getBranchCampaign", "CampaignIfCancelled", ["buyers", "pieces", "back_xof"]],
      [
        "getBranchCampaign",
        "CampaignResult",
        [
          ...["final_xof", "buyers", "pieces", "online_xof", "counter_xof", "left_to_collect_xof"],
          ...["to_hand_over", "handed_over", "late", "on_hold", "ended"],
        ],
      ],
      [
        "previewBranchCampaign",
        "CampaignPreview",
        [
          ...["product", "simulated", "currency", "free_units", "problems", "deposit", "yields", "will_say"],
          ...["terms_hash", "server_time"],
        ],
      ],
      [
        "previewBranchCampaign",
        "CampaignWillSay",
        ["places", "max_each", "minimum", "starting_xof", ...terms, "opens_at"],
      ],
      [
        "getBranchCampaignReadiness",
        "CampaignReadiness",
        ["can_publish", "eligibility", "check_state", "limits", "server_time"],
      ],
    ];
    for (const [id, schema, fields] of pinned) expect(own(id, schema), schema).toEqual([...new Set(fields)].sort());
  });

  it("gives the shop its numbers, and never a buyer, a number, a network, a payment or a place", () => {
    const fields = [...new Set(BRANCH_CAMPAIGN_OPERATIONS.flatMap(fieldsOf))];
    expect(fields.length).toBeGreaterThan(100);
    expect(
      fields.filter((field) =>
        /\.(?!business_name|name)\w*(?:user|phone|network|suffix|name|payment|participation)/u.test(field),
      ),
    ).toEqual([]);
    // The names it reads are the branch's and its zone's.
    expect(fields.filter((field) => field.endsWith("name"))).toEqual(["BranchRef.name", "ZoneRef.name"]);
  });

  it("keeps the count of those paying now for the shop and Studio: no buyer's or public answer has it", () => {
    const others = OPERATIONS.filter((op) => !IDS.includes(op.id) && op.studioRoles === undefined).flatMap(fieldsOf);
    const theirs = others.filter((field) => /\.(?:being_paid|free|stops|if_cancelled)$/u.test(field));
    expect([...new Set(theirs)]).toEqual(["StockCounts.free"]);
  });

  it("gives a purchase's payment to its buyer alone, beside what the plan adds", () => {
    const withPayment = OPERATIONS.filter((op) =>
      fieldsOf(op).some((field) => field === "Reservation.payment_id" || field === "Purchase.payment_id"),
    ).map((op) => op.id);
    expect(withPayment).toEqual(["createReservation", "getReservation", "cancelReservation", "getPurchase"]);
  });
});

describe("a shop's plan (M14, M15)", () => {
  it("shows every state, every stop and both who may cancel", () => {
    expect([...new Set(cards().map(({ value }) => value.state))].sort()).toEqual(enumOf("CampaignState").sort());
    const by = objects(IDS, "by", "at").map(({ value }) => value.by);
    expect([...new Set(by)].sort()).toEqual(["mon_bro", "shop"]);
    const stops = pages().flatMap(({ value }) => value.stops as string[]);
    expect([...new Set(stops)].sort()).toEqual(enumOf("CampaignStop").sort());
  });

  it("gives three numbers that add up to its places while anyone may join (T37)", () => {
    expect(cards().length).toBeGreaterThan(12);
    for (const { where, value } of cards()) {
      const total = xof(value, "confirmed") + xof(value, "being_paid") + xof(value, "free");
      if (value.state === "scheduled" || value.state === "open") expect(total, where).toBe(value.places);
      else {
        expect(value.free, where).toBe(0);
        expect(total, where).toBeLessThanOrEqual(xof(value, "places"));
      }
      if (!RUNNING.includes(value.state as string)) expect(value.being_paid, where).toBe(0);
    }
  });

  it("says each thing only while it's true: a price now, a final one, what a cancellation gives back, the result", () => {
    for (const { where, value } of cards()) {
      expect("provisional_xof" in value, where).toBe(RUNNING.includes(value.state as string));
      expect("final_xof" in value, where).toBe(value.state === "successful");
    }
    for (const { where, value } of pages()) {
      const state = value.state as string;
      expect("if_cancelled" in value, where).toBe(RUNNING.includes(state));
      expect("result" in value, where).toBe(state === "successful");
      expect("decided_at" in value, where).toBe(state === "successful" || state === "unsuccessful");
      expect("cancelled" in value, where).toBe(state === "cancelled");
      expect("back_xof" in value, where).toBe(state === "cancelled" || state === "unsuccessful");
      if ((value.stops as string[]).length > 0) expect(["scheduled", "open"], where).toContain(state);
    }
  });

  it("splits one final price, times its pieces, between what was paid online and the counter (T36, T38; ADR-095)", () => {
    const results = pages().filter(({ value }) => "result" in value);
    expect(results.length).toBeGreaterThan(3);
    for (const { where, value } of results) {
      const result = value.result as JsonObject;
      expect([result.final_xof, result.pieces], where).toEqual([value.final_xof, value.confirmed]);
      apart(where, value, xof(result, "buyers"), xof(result, "pieces"));
      const upfront = value.upfront as JsonObject;
      const online = Math.min(xof(upfront, "amount_xof"), xof(result, "final_xof"));
      const counter = xof(result, "final_xof") - online;
      // What ended without a sale is in no amount: its buyer's money went back. Purchases are counted by their buyers,
      // and amounts by the pieces of each.
      const least = xof(result, "to_hand_over") + xof(result, "handed_over");
      const sold = xof(result, "online_xof") / online;
      expect([result.online_xof, result.counter_xof], where).toEqual([sold * online, sold * counter]);
      expect(Number.isInteger(sold) && sold >= least && sold <= xof(result, "pieces"), where).toBe(true);
      if (value.max_each === 1) expect(sold, where).toBe(least);
      if (xof(result, "ended") === 0) expect(sold, where).toBe(result.pieces);
      const left = counter === 0 ? 0 : xof(result, "left_to_collect_xof") / counter;
      expect(result.left_to_collect_xof, where).toBe(left * counter);
      if (counter > 0) apart(where, value, xof(result, "to_hand_over"), left);
      expect(xof(result, "to_hand_over") + xof(result, "handed_over") + xof(result, "ended"), where).toBe(
        result.buyers,
      );
      expect(xof(result, "late"), where).toBeLessThanOrEqual(xof(result, "to_hand_over"));
      expect(xof(result, "on_hold"), where).toBeLessThanOrEqual(xof(result, "to_hand_over"));
    }
  });
});

describe("the amounts and dates of a shop's plan are its buyers' (T1, T31, T36, T38)", () => {
  it("has its prices in order, the right one marked, and the next one's missing buyers", () => {
    expect(pages().length).toBeGreaterThan(12);
    for (const { where, value } of pages()) pricesAgree(where, value);
  });

  it("gives back, together, what each paid for the product, and never the fees (T38, T39)", () => {
    for (const { where, value } of pages()) {
      const all = xof(value, "confirmed") * xof(value.upfront as JsonObject, "amount_xof");
      // Between its close and its decision, one of those who count may have their money already (T36).
      if ("if_cancelled" in value) {
        const { buyers, pieces, back_xof: back } = value.if_cancelled as Record<string, number>;
        apart(where, value, buyers ?? -1, pieces ?? -1);
        expect(pieces, where).toBeLessThanOrEqual(xof(value, "confirmed"));
        if (value.state !== "verifying") expect(pieces, where).toBe(value.confirmed);
        expect(back, where).toBe((pieces ?? -1) * xof(value.upfront as JsonObject, "amount_xof"));
      }
      expect("back_buyers" in value, where).toBe("back_xof" in value);
      if ("back_xof" in value) {
        expect(value.back_xof, where).toBe(all);
        apart(where, value, xof(value, "back_buyers"), xof(value, "confirmed"));
      }
    }
  });

  it("is where its dates say it is, by the server's clock (T1)", () => {
    for (const { where, value, now } of pages()) datesAgree(where, value, now);
  });

  it("is on its line as on its page, its maximum beside its price, and nothing stops it once it's over (T28)", () => {
    const lines = (values("listBranchCampaigns").flatMap(({ value }) => value.items) as JsonObject[]).map((line) => ({
      line,
      same: pages().find(({ value }) => ["id", "state", "confirmed"].every((field) => value[field] === line[field])),
    }));
    expect(lines.length).toBeGreaterThan(4);
    for (const { line, same } of lines) {
      const said = Object.keys(line).filter((field) => field !== "being_paid" && field !== "free");
      expect(same, JSON.stringify(line)).toBeDefined();
      expect(said.map((field) => [field, line[field]])).toEqual(said.map((field) => [field, same?.value[field]]));
    }
    for (const { where, value } of cards()) {
      if (!["scheduled", "open"].includes(value.state as string)) expect(value.stops, where).toEqual([]);
      if (value.final_xof !== undefined)
        expect(xof(value, "final_xof"), where).toBeLessThanOrEqual(xof(value, "maximum_xof"));
      if (value.provisional_xof !== undefined)
        expect(xof(value, "provisional_xof"), where).toBeLessThanOrEqual(xof(value, "maximum_xof"));
    }
  });
});

describe("whether the shop may publish (M13; spec §18; FQ146)", () => {
  it("says yes only when nothing is missing and the address may sell", () => {
    const answers = new Map(values("getBranchCampaignReadiness").map(({ where, value }) => [where, value]));
    const said = [...answers].map(([where, value]) => {
      const { status, missing } = value.eligibility as { status: string; missing: string[] };
      expect(missing.length > 0, where).toBe(status === "pending");
      // Never no without why: what the shop lacks, or its address's check.
      const allowed =
        status === "eligible" && [undefined, "approved"].includes(value.check_state as string | undefined);
      expect(value.can_publish, where).toBe(allowed);
      return [where.split("/")[1], value.can_publish];
    });
    expect(said).toEqual([
      ["ready", true],
      ["missing", false],
      ["closed_for_now", false],
      ["suspended", false],
      ["address_checked", true],
      ["address_not_checked", false],
    ]);
  });
});

describe("a draft's check (M13; T31; spec §10.2)", () => {
  it("asks for no minimum, and says how many pieces one buyer may take (ADR-095; FQ160)", () => {
    const by = new Map(previews().map(({ where, value }) => [where.split("/")[1], value]));
    const { max_each: each, minimum, tiers } = by.get("several_each")?.will_say as JsonObject;
    expect([each, minimum, (tiers as JsonObject[])[0]?.from]).toEqual([3, 1, 1]);
    expect(((by.get("empty")?.problems ?? []) as JsonObject[]).map(({ field }) => field)).not.toContain("minimum");
    expect(by.get("too_many_each")?.problems).toEqual([{ field: "max_each", problem: "too_high", most: 30 }]);
  });

  it("says what buyers will read, with the hash that publishes it, only when nothing is wrong", () => {
    for (const { where, value } of previews()) {
      const good = (value.problems as unknown[]).length === 0;
      expect(["will_say" in value, "terms_hash" in value], where).toEqual([good, good]);
      const yields = value.yields as JsonObject[];
      for (const line of yields) expect(xof(line, "online_xof") + xof(line, "counter_xof"), where).toBe(line.unit_xof);
      // Nothing about the prices, the minimum or the payment is wrong exactly when each price says what it brings.
      for (const short of (value.problems as JsonObject[]).filter(({ problem }) => problem === "not_enough_stock"))
        expect(short.most, where).toBe(value.free_units);
      const priced = (value.problems as JsonObject[]).every(
        ({ field }) => !["minimum", "tiers", "upfront", "deposit_xof"].includes(field as string),
      );
      const typed = (value.problems as JsonObject[]).every(({ problem }) => problem !== "missing");
      if (yields.length > 0) expect(priced, where).toBe(true);
      else expect(priced && typed, where).toBe(false);
      if (!good) continue;
      const will = value.will_say as JsonObject;
      const tiers = will.tiers as JsonObject[];
      expect(yields.map(({ from, unit_xof }) => [from, unit_xof])).toEqual(
        tiers.map(({ from, unit_xof }) => [from, unit_xof]),
      );
      const upfront = will.upfront as JsonObject;
      const range = value.deposit as JsonObject;
      expect(upfront.kind, where).toBe("deposit");
      for (const line of yields) expect(line.online_xof, where).toBe(upfront.amount_xof);
      const deposit = xof(upfront, "amount_xof");
      expect(deposit >= xof(range, "least_xof") && deposit <= xof(range, "most_xof"), where).toBe(true);
      expect(deposit % xof(range, "step_xof"), where).toBe(0);
    }
  });

  it("takes a draft as it's typed: a row half filled, or 0, is a problem on its field and never a refusal (T31)", () => {
    const terms = (value: object) =>
      Schema.Check(CampaignPreviewRequest, { registration_id: "bpr_boutique_a_ventilateur", terms: value });
    expect(terms({})).toBe(true);
    expect(terms({ places: 0, minimum: 0, warranty_months: 61, deposit_xof: 0, tiers: [{ from: 1 }, {}] })).toBe(true);
    expect(terms({ tiers: [{ from: 0, unit_xof: 0 }] })).toBe(true);
    expect(terms({ places: "30" })).toBe(false);
    expect(terms({ colour: "red" })).toBe(false);
  });

  it("gives a bound with each kind of problem that has one, and with no other", () => {
    const bounds: Record<string, string> = {
      too_low: "least",
      too_high: "most",
      not_enough_stock: "most",
      above_day_price: "most",
      too_early: "earliest",
      too_late: "latest",
    };
    const problems = previews().flatMap(({ value }) => value.problems as JsonObject[]);
    const words = (((schemas.CampaignTermsProblem as JsonObject).properties as JsonObject).problem as JsonObject).enum;
    expect([...new Set(problems.map((problem) => problem.problem as string))].sort()).toEqual(
      [...(words as string[])].sort(),
    );
    for (const problem of problems) {
      const bound = bounds[problem.problem as string];
      expect(["least", "most", "earliest", "latest"].filter((field) => field in problem)).toEqual(
        bound === undefined ? [] : [bound],
      );
    }
  });
});

describe("a purchase a plan made (B23, B24, M16, M17; ADR-078)", () => {
  it("collects the final price less what was paid online, and nothing once it's over (T25, T39)", () => {
    expect(purchases().length).toBeGreaterThan(15);
    for (const { where, value, from } of purchases()) {
      const waiting = value.state === "ready" || value.state === "reserved";
      if ("amount_due_xof" in value)
        expect(value.amount_due_xof, where).toBe(waiting ? xof(from, "final_xof") - xof(from, "paid_online_xof") : 0);
      if ("total_xof" in value) expect(value.total_xof, where).toBe(from.final_xof);
      // Why it ended: always said, but to a cashier, and never while it hasn't (T9, T13).
      const over = value.state === "cancelled" || value.state === "resolved";
      expect("ended_because" in from, where).toBe(over && !where.startsWith("getBranchPurchase/from_a_plan_ended"));
      expect(xof(from, "paid_online_xof"), where).toBeLessThanOrEqual(xof(from, "final_xof"));
      if (from.late === true) expect(waiting, where).toBe(true);
      // Every page that shows what was paid online can say it's the simulation's, without another read (T44).
      expect(from.simulated, where).toBe(true);
    }
  });

  it("shows every way it may end, and « Je ne peux pas fournir » answers its own", () => {
    const ends = purchases().flatMap(({ from }) => ("ended_because" in from ? [from.ended_because as string] : []));
    expect([...new Set(ends)].sort()).toEqual(enumOf("CampaignPurchaseEnd").sort());
    const reported = values("reportPurchaseNotSupplied").map(
      ({ value }) => (value.campaign as JsonObject).ended_because,
    );
    expect(reported).toEqual(["not_supplied"]);
  });

  it("never lapses, whatever its deadline (T43; FQ135)", () => {
    const late = purchases().filter(({ from }) => from.late === true);
    expect(late.length).toBeGreaterThan(2);
    for (const { where, value, now } of plansPages()) {
      const waiting = value.state === "ready" || value.state === "reserved";
      const passed = Date.parse(now) >= Date.parse(value.deadline as string);
      expect((value.campaign as JsonObject).late, where).toBe(waiting && passed);
    }
    for (const { where, value } of purchases()) expect(value.state, where).not.toBe("expired");
  });

  it("writes on its receipt what was paid online and at the counter, apart, and never what goes back", () => {
    const receipts = purchases().filter(({ value }) => "receipt" in value);
    expect(receipts.length).toBeGreaterThan(3);
    for (const { where, value, from } of receipts) {
      const receipt = value.receipt as JsonObject;
      expect([receipt.total_xof, receipt.paid_online_xof], where).toEqual([from.final_xof, from.paid_online_xof]);
      expect(xof(receipt, "paid_online_xof") + xof(receipt, "paid_at_counter_xof"), where).toBe(receipt.total_xof);
      expect("counter_receipt_reference" in receipt, where).toBe(xof(receipt, "paid_at_counter_xof") > 0);
    }
  });
});
