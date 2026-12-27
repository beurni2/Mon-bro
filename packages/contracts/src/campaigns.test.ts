// Plans d'offre in the contract, part 1 (docs/plans/stage-6-api.md): who reads what, which states and amounts go
// together, and that every example adds up. The rules every operation follows are in contract.test.ts.
// Sources: spec §10 to §13, §30; ux §11; T7, T9, T10, T16, T28, T31 to T39, T44.
import { describe, expect, it } from "vitest";

import { errorsOf, type JsonObject } from "./document.ts";
import { enumOf, fieldsOf, objects, schemas, values } from "./examples.testing.ts";
import type { Operation } from "./operation.ts";
import { CAMPAIGN_OPERATIONS } from "./operations/campaigns.ts";
import { OPERATIONS } from "./operations/index.ts";

const IDS = CAMPAIGN_OPERATIONS.map((op) => op.id);
const operation = (id: string): Operation => {
  const op = OPERATIONS.find((candidate) => candidate.id === id);
  if (op === undefined) throw new Error(`${id} isn't declared`);
  return op;
};
const own = (id: string, schema: string) =>
  fieldsOf(operation(id))
    .filter((field) => field.startsWith(`${schema}.`))
    .map((field) => field.slice(schema.length + 1));
const xof = (row: JsonObject, field: string) => row[field] as number;
const cards = () => objects([...IDS, "getPublicStorefront"], "confirmed", "places", "maximum_xof");
const pages = () => objects(IDS, "tiers", "places", "closes_at");
const places = () => objects(IDS, "campaign_id", "payment_id", "can_cancel");

const CARD = [
  "id",
  "state",
  "simulated",
  "currency",
  "product",
  "shop",
  "full_for_now",
  "suspended",
  "confirmed",
  "places",
  "minimum",
  "provisional_xof",
  "maximum_xof",
  "final_xof",
  "upfront",
  "opens_at",
  "closes_at",
];

describe("a plan's operations for buyers and guests (spec §30)", () => {
  it("are seven: two anyone reads, two a buyer reads, and three commands", () => {
    expect(IDS).toEqual([
      "listCampaigns",
      "getCampaign",
      "getMyCampaign",
      "listMyParticipations",
      "createCampaignQuote",
      "joinCampaign",
      "cancelParticipation",
    ]);
    expect(CAMPAIGN_OPERATIONS.filter((op) => op.public).map((op) => op.id)).toEqual(["listCampaigns", "getCampaign"]);
    expect(CAMPAIGN_OPERATIONS.filter((op) => op.idempotent).map((op) => op.id)).toEqual([
      "createCampaignQuote",
      "joinCampaign",
      "cancelParticipation",
    ]);
  });

  it("answer 202 to joining: the payment has started, and nothing is confirmed (spec §30; T34)", () => {
    expect(operation("joinCampaign").ok.status).toBe(202);
  });

  it("take one amount from the phone, the maximum the buyer read and accepted, and need the box ticked (T33; A11)", () => {
    const body = schemas.CampaignJoin as { properties: Record<string, JsonObject>; required: string[] };
    expect(Object.keys(body.properties).sort()).toEqual([
      "accepts_maximum_xof",
      "accepts_pickup_outside_my_zones",
      "accepts_terms",
      "network_id",
      "quote_id",
      "terms_hash",
    ]);
    expect(body.required).toEqual(["quote_id", "terms_hash", "network_id", "accepts_maximum_xof", "accepts_terms"]);
    expect(body.properties.accepts_terms).toMatchObject({ const: true });
    expect(body.properties.accepts_pickup_outside_my_zones).toMatchObject({ const: true });
  });

  it("say when a quote is over and when no place is free, each in its own words, only where it can happen", () => {
    const having = (code: string) => OPERATIONS.filter((op) => errorsOf(op).includes(code as never)).map((op) => op.id);
    expect(having("QUOTE_STALE")).toEqual(["joinCampaign"]);
    expect(having("CAMPAIGN_FULL")).toEqual(["createCampaignQuote", "joinCampaign"]);
  });
});

describe("who reads what (T7, T9, T10)", () => {
  it("shows a plan to anyone by its own fields: never a buyer, a place being paid, a branch's id or the shop's stock", () => {
    expect(own("listCampaigns", "CampaignSummary")).toEqual([...CARD].sort());
    expect(own("getCampaign", "Campaign")).toEqual(
      [
        ...CARD,
        "warranty_months",
        "lowest_xof",
        "tiers",
        "next",
        "balance",
        "cancel_before",
        "pickup",
        "result_expected_at",
        "decided_at",
        "server_time",
      ].sort(),
    );
    expect(own("getCampaign", "DailyPriceShop")).toEqual(["name", "public_id", "zone"]);
    expect(own("getCampaign", "PickupPlace")).toEqual(["address", "hours", "landmark"]);
    expect(own("getCampaign", "CampaignProduct")).toEqual(["catalog_version", "condition", "variant"]);
    expect(own("getCampaign", "CampaignUpfront")).toEqual(["amount_xof", "fees_xof", "kind", "total_xof"]);
    expect(own("getCampaign", "CampaignTier")).toEqual(["current", "from", "to", "unit_xof"]);
    expect(own("getCampaign", "CampaignNext")).toEqual(["missing", "unit_xof"]);
    expect(own("getCampaign", "CampaignBalance")).toEqual(["most_xof", "now_xof"]);
    expect(own("getCampaign", "CampaignPickup")).toEqual(["from", "place", "until"]);
    // A shop's page lists its plans by the same card, and nothing more of them.
    const shown = (id: string) => fieldsOf(operation(id)).filter((field) => field.startsWith("Campaign"));
    expect(shown("getPublicStorefront")).toEqual(
      shown("listCampaigns").filter((field) => !field.startsWith("CampaignPage.")),
    );
    for (const id of ["listCampaigns", "getCampaign"])
      for (const field of fieldsOf(operation(id)))
        expect(field, `${id} ${field}`).not.toMatch(
          /^(?:Participation|MyCampaign|BranchRef|Payment)\b|buyer|participant|paying|held|free|stock|pool|branch|merchant|phone|budget|reason/u,
        );
  });

  it("shows a buyer their own place, by our own payment's id: nothing of the partner's nor of anybody else", () => {
    expect(own("getMyCampaign", "Participation")).toEqual(
      [
        "id",
        "campaign_id",
        "state",
        "ended_because",
        "held_until",
        "payment_id",
        "payment_state",
        "paid_xof",
        "fees_xof",
        "can_cancel",
        "back_if_cancelled_xof",
        "pickup_balance_xof",
        "refund_owed_xof",
        "refunded_xof",
        "refund_state",
        "reservation_id",
        "purchase_id",
      ].sort(),
    );
    expect(own("getMyCampaign", "MyCampaign")).toEqual(["campaign", "outside_my_zones", "participation"]);
    for (const id of ["getMyCampaign", "listMyParticipations", "createCampaignQuote", "joinCampaign"])
      for (const field of fieldsOf(operation(id)))
        expect(field, `${id} ${field}`).not.toMatch(/provider|partner|account|journal|phone|budget|paying|free/u);
  });
});

describe("every plan the mock shows", () => {
  it("covers every state of a plan and of a place, and every reason a place ends", () => {
    expect([...new Set(pages().map(({ value }) => value.state as string))].sort()).toEqual(
      enumOf("CampaignState").sort(),
    );
    expect([...new Set(places().map(({ value }) => value.state as string))].sort()).toEqual(
      enumOf("ParticipationState").sort(),
    );
    const reasons = places().flatMap(({ value }) => (value.state === "ended" ? [value.ended_because as string] : []));
    expect([...new Set(reasons)].sort()).toEqual(enumOf("ParticipationEnd").sort());
  });

  it("is the simulated partner's, and shows one price: provisional until it's decided, final only with success, always with its maximum (T28, T36, T44)", () => {
    for (const { where, value } of cards()) {
      const state = value.state as string;
      const { places: all, minimum, confirmed, full_for_now: full, suspended, upfront } = value;
      expect(value.simulated, where).toBe(true);
      expect("provisional_xof" in value, where).toBe(["scheduled", "open", "verifying"].includes(state));
      expect("final_xof" in value, where).toBe(state === "successful");
      if (state !== "open") expect(full, where).toBe(false);
      // Every place paid for is every place taken: the plan can't say it still has one.
      if (state === "open" && confirmed === all) expect(full, where).toBe(true);
      if (!["scheduled", "open"].includes(state)) expect(suspended, where).toBe(false);
      expect(confirmed as number, where).toBeLessThanOrEqual(all as number);
      expect(minimum as number, where).toBeLessThanOrEqual(all as number);
      if (state === "successful") expect(confirmed as number, where).toBeGreaterThanOrEqual(minimum as number);
      if (state === "unsuccessful") expect(confirmed as number, where).toBeLessThan(minimum as number);
      const online = upfront as JsonObject;
      if (online.kind === "full") expect(online.amount_xof, where).toBe(value.maximum_xof);
      else expect(xof(online, "amount_xof"), where).toBeLessThan(xof(value, "maximum_xof"));
      expect(online.total_xof, where).toBe(xof(online, "amount_xof") + xof(online, "fees_xof"));
    }
  });

  it("has its prices in order, from one buyer to its last place, and the right one marked (T31, T36)", () => {
    for (const { where, value } of pages()) {
      const tiers = value.tiers as JsonObject[];
      const confirmed = value.confirmed as number;
      tiers.forEach((tier, i) => {
        const before = tiers[i - 1];
        expect(tier.from, where).toBe(before === undefined ? 1 : xof(before, "to") + 1);
        if (before !== undefined) expect(xof(tier, "unit_xof"), where).toBeLessThan(xof(before, "unit_xof"));
      });
      expect(tiers.at(-1)?.to, where).toBe(value.places);
      expect(tiers[0]?.unit_xof, where).toBe(value.maximum_xof);
      expect(tiers.at(-1)?.unit_xof, where).toBe(value.lowest_xof);
      // A deposit never passes the lowest price it can end at (T31).
      const online = value.upfront as JsonObject;
      if (online.kind === "deposit")
        expect(xof(online, "amount_xof"), where).toBeLessThanOrEqual(xof(value, "lowest_xof"));
      const current = tiers.filter((tier) => tier.current === true);
      const over = ["unsuccessful", "cancelled"].includes(value.state as string);
      expect(current.length, where).toBe(over ? 0 : 1);
      if (current[0] === undefined) continue;
      const reached = Math.max(1, confirmed);
      expect(xof(current[0], "from") <= reached && reached <= xof(current[0], "to"), where).toBe(true);
      expect(current[0].unit_xof, where).toBe(value.final_xof ?? value.provisional_xof);
      const following = tiers[tiers.indexOf(current[0]) + 1];
      expect(value.next, where).toEqual(
        !["scheduled", "open"].includes(value.state as string) || following === undefined
          ? undefined
          : { missing: xof(following, "from") - confirmed, unit_xof: following.unit_xof },
      );
    }
  });

  it("says what would be left at the shop, now and at most, and nothing when all is paid online (T38)", () => {
    for (const { where, value } of [...pages(), ...objects(IDS, "terms_hash", "due_now_xof")]) {
      const upfront = value.upfront as JsonObject | undefined;
      const kind = upfront?.kind ?? value.kind;
      const paid = (upfront?.amount_xof ?? value.due_now_xof) as number;
      if (value.provisional_xof === undefined) expect(value.balance, where).toBeUndefined();
      else
        expect(value.balance, where).toEqual(
          kind === "full"
            ? { now_xof: 0, most_xof: 0 }
            : { now_xof: xof(value, "provisional_xof") - paid, most_xof: xof(value, "maximum_xof") - paid },
        );
      if (value.total_now_xof !== undefined)
        expect(value.total_now_xof, where).toBe(xof(value, "due_now_xof") + xof(value, "fees_now_xof"));
    }
  });

  it("is where its dates say it is, by the server's clock (T1)", () => {
    for (const { where, value, now } of pages()) {
      const opens = value.opens_at as string;
      const closes = value.closes_at as string;
      const pickup = value.pickup as JsonObject;
      expect(opens < closes && (value.cancel_before as string) <= closes, where).toBe(true);
      expect(closes < (value.result_expected_at as string), where).toBe(true);
      expect((value.result_expected_at as string) < (pickup.from as string), where).toBe(true);
      expect((pickup.from as string) < (pickup.until as string), where).toBe(true);
      const state = value.state as string;
      if (state === "scheduled") expect(now < opens, where).toBe(true);
      if (state === "open") expect(opens <= now && now < closes, where).toBe(true);
      if (["verifying", "successful", "unsuccessful"].includes(state)) expect(closes <= now, where).toBe(true);
      expect("decided_at" in value, where).toBe(["successful", "unsuccessful"].includes(state));
    }
  });
});

describe("every place the mock shows (T32 to T35, T39)", () => {
  it("says why it ended, when it's held, what may be left and what comes back, and nothing it doesn't have", () => {
    for (const { where, value } of places()) {
      const state = value.state as string;
      const payment = value.payment_state as string;
      const paid = xof(value, "paid_xof");
      const back = xof(value, "refund_owed_xof") + xof(value, "refunded_xof");
      expect("ended_because" in value, where).toBe(state === "ended");
      expect("held_until" in value, where).toBe(state === "paying");
      for (const field of ["pickup_balance_xof", "reservation_id", "purchase_id"])
        if (field in value) expect(state, `${where} ${field}`).toBe("counted");
      // One or the other: a purchase to come still has its balance, a collected one has only its page.
      expect("reservation_id" in value, where).toBe("purchase_id" in value);
      if (state === "counted") expect("pickup_balance_xof" in value || "purchase_id" in value, where).toBe(true);
      if (["paying", "checking"].includes(state)) expect(["pending", "to_verify"], where).toContain(payment);
      // Paid is what the partner confirmed of the sum asked, and has kept: never a guess (T34). A confirmed place keeps
      // it while its payment is looked at again.
      if (["confirmed", "counted"].includes(state)) expect(paid, where).toBeGreaterThan(0);
      if (paid > 0) expect(["confirmed", "to_verify"], where).toContain(payment);
      else expect(xof(value, "fees_xof"), where).toBe(0);
      // Money the partner has and that bought nothing goes back, and nothing else does.
      if (paid === 0) expect(back > 0, where).toBe(payment === "confirmed");
      expect("back_if_cancelled_xof" in value, where).toBe(value.can_cancel === true && state === "confirmed");
      if ("back_if_cancelled_xof" in value) expect(value.back_if_cancelled_xof, where).toBe(paid);
      if (value.can_cancel === true) expect(["paying", "checking", "confirmed"], where).toContain(state);
      expect("refund_state" in value, where).toBe(back > 0);
      if (state === "ended" && paid > 0) expect(back, where).toBeGreaterThanOrEqual(paid);
    }
  });

  it("is held for five minutes at most, and is over once its payment failed or was taken back", () => {
    for (const { where, value } of objects(["getMyCampaign", "joinCampaign"], "participation")) {
      const place = value.participation as JsonObject;
      const now = ((value.campaign as JsonObject | undefined) ?? value).server_time as string;
      if (place.state === "paying") {
        const left = Date.parse(place.held_until as string) - Date.parse(now);
        expect(left > 0 && left <= 300_000, where).toBe(true);
      }
      // A payment that failed or was taken back leaves no place.
      if (["failed", "reversed"].includes(place.payment_state as string)) expect(place.state, where).toBe("ended");
    }
  });

  it("says when joining gave back the place this buyer already had, from another phone (F01, T35)", () => {
    const joined = new Map(values("joinCampaign").map(({ where, value }) => [where, value]));
    const made = joined.get("joinCampaign/paying");
    const again = joined.get("joinCampaign/already_paying");
    expect([made?.resumed, again?.resumed, joined.size]).toEqual([false, true, 2]);
    expect(again?.participation).toEqual(made?.participation);
  });

  it("keeps the fees out of what comes back, and shows it on a place that has some (T38; spec §13)", () => {
    const some = places().filter(({ value }) => xof(value, "fees_xof") > 0);
    expect(some.map(({ where }) => where)).toEqual([expect.stringContaining("getMyCampaign/with_fees")]);
    for (const { value } of some) {
      expect(value.back_if_cancelled_xof).toBe(3_000);
      expect([value.paid_xof, value.fees_xof]).toEqual([3_000, 100]);
    }
  });

  it("agrees with its plan: the balance is the final price less what was paid, and never below 0 (T39)", () => {
    for (const { where, value } of objects(["getMyCampaign", "listMyParticipations"], "campaign", "participation")) {
      const plan = value.campaign as JsonObject;
      const place = value.participation as JsonObject;
      expect(place.campaign_id, where).toBe(plan.id);
      if (place.can_cancel === true) expect(plan.state, where).toBe("open");
      if (["paying", "checking", "confirmed"].includes(place.state as string))
        expect(["open", "verifying"], where).toContain(plan.state);
      if (place.state !== "counted") continue;
      expect(plan.state, where).toBe("successful");
      const left = xof(plan, "final_xof") - xof(place, "paid_xof");
      if ("pickup_balance_xof" in place) expect(place.pickup_balance_xof, where).toBe(Math.max(0, left));
      // More than the difference, when the partner had taken more than it was asked.
      expect(place.refund_owed_xof, where).toBeGreaterThanOrEqual(Math.max(0, -left));
    }
  });
});
