// Plans d'achat in the contract (docs/plans/stage-7-api.md): who reads what, what never appears, and that every example adds
// up. The rules every operation follows are in contract.test.ts.
// Sources: spec §7, §8, §29; ux §09, §10; T1, T7, T9, T10, T12, T13, T16, T18, T29, T65, T66; ADR-110 to ADR-112.
import { describe, expect, it } from "vitest";

import { errorsOf, type JsonObject } from "./document.ts";
import { enumOf, fieldsOf, objects, schemas, values } from "./examples.testing.ts";
import { errorExample } from "./fixtures/examples.ts";
import type { Operation } from "./operation.ts";
import { BUYING_PLAN_OPERATIONS } from "./operations/buying-plans.ts";
import { OPERATIONS } from "./operations/index.ts";
import { STUDIO_BUYING_PLAN_OPERATIONS } from "./operations/studio-buying-plans.ts";

const PEOPLE = BUYING_PLAN_OPERATIONS.filter((op) => !op.path.startsWith("/v1/branches/")).map((op) => op.id);
const SHOP = ["listBranchBuyingPlans", "getBranchBuyingPlan", "proposeBranchCampaign"];
const STUDIO = STUDIO_BUYING_PLAN_OPERATIONS.map((op) => op.id);
const ALL = [...PEOPLE, ...SHOP, ...STUDIO];
const DAY = 86_400_000;

const operation = (id: string): Operation => {
  const op = OPERATIONS.find((candidate) => candidate.id === id);
  if (op === undefined) throw new Error(`${id} isn't declared`);
  return op;
};
const own = (id: string, schema: string) =>
  fieldsOf(operation(id))
    .filter((field) => field.startsWith(`${schema}.`))
    .map((field) => field.slice(schema.length + 1));
const properties = (name: string) => Object.keys((schemas[name] as { properties: object }).properties).sort();
const required = (name: string) => (schemas[name] as { required?: string[] }).required ?? [];
const number = (row: JsonObject, field: string) => row[field] as number;
const ids = (zones: unknown) => (zones as JsonObject[]).map((zone) => zone.id as string);

/** A plan as anyone, its creator, a member or Studio reads it, on a line or on its page. */
const plans = () => objects(ALL, "interested", "proposals", "ends_at");
const branchPlans = () => objects(SHOP, "interested_here");
const branchPages = () => objects(SHOP, "interested_here", "matches");

const TERMS = ["condition", "creator_name", "desired_xof", "details", "id", "product"];
const LINE = [...TERMS, "ended_at", "ends_at", "interested", "proposals", "state", "takes_members"].sort();

describe("the operations of Plans d'achat (spec §7, §8, §29)", () => {
  it("are eighteen: eight for anyone signed in, three anyone reads, three a shop's, four Studio's", () => {
    expect(BUYING_PLAN_OPERATIONS.filter((op) => op.public).map((op) => op.id)).toEqual([
      "listBuyingPlans",
      "getBuyingPlan",
      "listBuyingPlanProposals",
    ]);
    expect([PEOPLE.length, SHOP.length, STUDIO.length]).toEqual([11, 3, 4]);
    expect(BUYING_PLAN_OPERATIONS).toHaveLength(14);
  });

  it("join, change zones and leave by the version the person read, and publish, close, report and answer once (T54)", () => {
    expect(ALL.filter((id) => operation(id).versioned)).toEqual([
      "setBuyingPlanMembership",
      "leaveBuyingPlan",
      "decideStudioBuyingPlan",
    ]);
    expect(ALL.filter((id) => operation(id).idempotent)).toEqual([
      "createBuyingPlan",
      "closeBuyingPlan",
      "reportBuyingPlan",
      "proposeBranchCampaign",
      "decideStudioBuyingPlan",
    ]);
    expect(operation("leaveBuyingPlan").ok).toEqual({ status: 204 });
  });

  it("let only an administrator decide, and support read (spec §19)", () => {
    for (const op of STUDIO_BUYING_PLAN_OPERATIONS)
      expect(op.studioRoles, op.id).toEqual(op.id === "decideStudioBuyingPlan" ? ["admin"] : ["support", "admin"]);
  });

  it("ask for a price hoped for, zones and a name to show, and nothing of a private request (P05, T8)", () => {
    expect(properties("BuyingPlanCreate")).toEqual([
      "condition",
      "creator_name",
      "desired_xof",
      "details",
      "product",
      "zone_ids",
    ]);
    expect([...required("BuyingPlanCreate")].sort()).toEqual(properties("BuyingPlanCreate"));
    expect(properties("BuyingPlanMembership")).toEqual(["zone_ids"]);
    expect(properties("BuyingPlanProposalCreate")).toEqual(["campaign_id"]);
  });

  it("say when one may start no more plans, and when a shop is outside the plan's zones, only where it can happen", () => {
    const having = (code: string) => OPERATIONS.filter((op) => errorsOf(op).includes(code as never)).map((op) => op.id);
    expect(having("BUYING_PLAN_LIMIT")).toEqual(["createBuyingPlan"]);
    expect(having("ZONE_NOT_ACCEPTED")).toEqual(["createCampaignQuote"]);
    expect(errorExample("ZONE_NOT_ACCEPTED").zone).toEqual({ id: "zone_ouaga_2000", name: "Ouaga 2000" });
    // Where the buyer came from, and what the shop answers, are theirs to say or not.
    expect(required("CampaignQuoteCreate")).not.toContain("buying_plan_id");
    expect(required("CampaignPublication")).not.toContain("buying_plan_id");
  });
});

describe("who reads what (T7, T9, T10, T12, T13)", () => {
  it("shows anyone the plan, its creator's first name and how many want it: never who, nor where one of them can collect", () => {
    expect(own("listBuyingPlans", "BuyingPlanSummary")).toEqual(LINE);
    expect(own("getBuyingPlan", "BuyingPlan")).toEqual([...LINE, "images", "server_time", "zones"].sort());
    expect(own("getBuyingPlan", "BuyingPlanProduct")).toEqual([
      "brand",
      "entry_id",
      "grade",
      "image",
      "kind",
      "model",
      "pack",
      "title",
      "version",
    ]);
    for (const [kind, more] of [["Choice"], ["Number", "comparison"], ["Boolean"]])
      expect(own("getBuyingPlan", `BuyingPlan${kind ?? ""}Detail`), kind).toEqual(
        ["display", "key", "label", "type", "value", ...(more === undefined ? [] : [more])].sort(),
      );
    expect(own("listBuyingPlanProposals", "BuyingPlanProposalPage")).toEqual([
      "items",
      "next_cursor",
      "server_time",
      "total",
    ]);
    for (const id of ["listBuyingPlans", "getBuyingPlan", "listBuyingPlanProposals"])
      for (const field of fieldsOf(operation(id)))
        expect(field, `${id} ${field}`).not.toMatch(
          /member(?!s$)|role|my|mine|participation|buyer|phone|budget|branch|merchant|registration|account|report|reason/u,
        );
  });

  it("shows someone their own part: their role, their zones and its version, and never another person", () => {
    expect(own("getMyBuyingPlan", "MyBuyingPlan")).toEqual(["plan", "role", "version", "zones"]);
    expect(own("listMyBuyingPlans", "MyBuyingPlanSummary")).toEqual(["last_proposal_at", "plan", "role"]);
    expect(own("listMyBuyingPlanProposals", "MyBuyingPlanProposal")).toEqual([
      "campaign",
      "in_my_zones",
      "participation_state",
    ]);
    for (const id of PEOPLE)
      for (const field of fieldsOf(operation(id)))
        expect(field, `${id} ${field}`).not.toMatch(
          /phone|budget|branch_|merchant|registration|account|members$(?<!takes_members)/u,
        );
  });

  it("shows a shop what people want and how many can collect where: never a person, nor another shop's offer", () => {
    const line = [...TERMS, "answered", "ends_at", "interested_here", "zone"].sort();
    expect(own("listBranchBuyingPlans", "BranchBuyingPlanSummary")).toEqual(line);
    const answer = ["answer", "answered_at", "campaign_id"];
    expect(own("getBranchBuyingPlan", "BranchBuyingPlan")).toEqual(
      [
        ...TERMS,
        ...answer,
        ...["ends_at", "images", "interested", "interested_here", "matches", "server_time", "zone", "zones"],
      ].sort(),
    );
    expect(own("getBranchBuyingPlan", "BuyingPlanZoneCount")).toEqual(["interested", "zone"]);
    // `id` and `can_answer` are its own Plan d'offre's.
    expect(own("getBranchBuyingPlan", "BuyingPlanMatch")).toEqual([
      "campaign",
      "can_answer",
      "condition",
      "id",
      "registration_id",
      "variant",
    ]);
    for (const id of SHOP)
      for (const field of fieldsOf(operation(id)))
        expect(field, `${id} ${field}`).not.toMatch(
          /member|buyer|phone|budget|proposals|CampaignSummary|public_id|confirmed|unit_xof|paid|reserved|state/u,
        );
  });

  it("shows Mon Bro a plan's creator by a masked reference, and never who reported it nor who joined", () => {
    const line = [...LINE, "open_reports", "started_at", "zones"];
    expect(own("listStudioBuyingPlans", "StudioBuyingPlanSummary")).toEqual([...line].sort());
    expect(own("getStudioBuyingPlan", "StudioBuyingPlan")).toEqual(
      [...line, "creator", "decisions", "images", "offers", "reports", "server_time", "version"].sort(),
    );
    expect(own("getStudioBuyingPlan", "StudioBuyingPlanReport")).toEqual([
      "id",
      "note",
      "reason",
      "received_at",
      "state",
    ]);
    expect(own("getStudioBuyingPlan", "StudioBuyingPlanDecision")).toEqual([
      "by",
      "decided_at",
      "id",
      "outcome",
      "reason",
      "reports_decided",
    ]);
    expect(own("listStudioBuyingPlanReports", "StudioBuyingPlanReportSummary")).toEqual([
      "buying_plan_id",
      "condition",
      "creator",
      "creator_name",
      "first_reported_at",
      "outcome",
      "plan_state",
      "reasons",
      "reports",
      "state",
      "title",
    ]);
    for (const id of STUDIO)
      for (const field of fieldsOf(operation(id)))
        expect(field, `${id} ${field}`).not.toMatch(/(?<!takes_)member|phone|budget|reporter|buyer_|account_id/u);
    for (const { where, value } of objects(STUDIO, "creator"))
      expect(value.creator, where).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/u);
  });

  it("has its own shapes: no private request, no price of the day, and none of them has a plan (T66)", () => {
    for (const id of ALL)
      for (const field of fieldsOf(operation(id)))
        expect(field, `${id} ${field}`).not.toMatch(/^(?:Intent(?!Condition)|Offer|DailyPrice(?!Shop)|BranchIntent)/u);
    const others = OPERATIONS.filter((op) => !ALL.includes(op.id) && !op.path.startsWith("/v1/studio/"));
    for (const op of others)
      for (const field of fieldsOf(op)) expect(field, `${op.id} ${field}`).not.toMatch(/buying_plan|BuyingPlan/iu);
  });
});

describe("every plan the mock shows", () => {
  it("covers every state, every role and every outcome", () => {
    const all = (field: string, rows: { value: JsonObject }[]) =>
      [...new Set(rows.map(({ value }) => value[field] as string))].sort();
    expect(all("state", plans())).toEqual(enumOf("BuyingPlanState").sort());
    expect(all("role", objects(PEOPLE, "role"))).toEqual(enumOf("BuyingPlanRole").sort());
    expect(all("outcome", objects(STUDIO, "outcome"))).toEqual(enumOf("StudioBuyingPlanOutcome").sort());
  });

  it("is for an entry of the catalog at a price hoped for, by people counted one each (T12, T29)", () => {
    for (const { where, value } of plans()) {
      expect(number(value, "desired_xof"), where).toBeGreaterThan(0);
      // The line's photograph is the page's first.
      const { image } = value.product as { image?: JsonObject };
      if ("zones" in value && !("open_reports" in value))
        expect((value.images as JsonObject[] | undefined)?.[0], where).toEqual(image);
      expect(number(value, "interested"), where).toBeGreaterThanOrEqual(value.state === "open" ? 1 : 0);
    }
  });

  it("lasts thirty days at most, is over when it says so, and takes nobody then (T1; FQ178)", () => {
    for (const { where, value, now } of plans()) {
      const ends = value.ends_at as string;
      const over = value.state !== "open";
      expect("ended_at" in value, where).toBe(over);
      if (over) expect((value.ended_at as string) <= ends && (value.ended_at as string) <= now, where).toBe(true);
      else expect(now < ends, where).toBe(true);
      if (over || (value.zones as unknown[] | undefined)?.length === 0) expect(value.takes_members, where).toBe(false);
      if ("started_at" in value)
        expect(Date.parse(ends) - Date.parse(value.started_at as string), where).toBe(30 * DAY);
    }
  });

  it("names its creator while it's open, and no longer once removed or over for seven days (FQ183)", () => {
    for (const { where, value, now } of plans()) {
      if (value.state === "open") expect("creator_name" in value, where).toBe(true);
      if (value.state === "removed") expect("creator_name" in value, where).toBe(false);
      const over = "ended_at" in value && Date.parse(now) - Date.parse(value.ended_at as string) >= 7 * DAY;
      if (over && value.proposals === 0) expect("creator_name" in value, where).toBe(false);
    }
  });

  it("is read once removed only by those who are in it, and by Studio (T7)", () => {
    const gone = plans().filter(({ value }) => value.state === "removed");
    expect([...new Set(gone.map(({ where }) => where.split("/")[0]))].sort()).toEqual([
      "decideStudioBuyingPlan",
      "getMyBuyingPlan",
      "getStudioBuyingPlan",
      "listMyBuyingPlans",
    ]);
    for (const { where, value } of objects(PEOPLE, "plan"))
      if ((value.plan as JsonObject).state === "removed") expect("role" in value, where).toBe(true);
  });

  it("counts Debby once after joining, and no longer after leaving", () => {
    const seen = new Map(
      [...values("getMyBuyingPlan"), ...values("setBuyingPlanMembership")].map(({ where, value }) => [where, value]),
    );
    const interested = (where: string) => (seen.get(where)?.plan as JsonObject).interested;
    expect(
      ["getMyBuyingPlan/not_in_it", "setBuyingPlanMembership/joined", "setBuyingPlanMembership/zone_added"].map(
        interested,
      ),
    ).toEqual([46, 47, 47]);
    expect(interested("getMyBuyingPlan/left")).toBe(46);
    expect(values("getBuyingPlan")[0]?.value.interested).toBe(46);
  });

  it("gives someone their own zones among the plan's, the creator all of them, and a version from 1 (T18; ADR-112)", () => {
    for (const { where, value } of objects(PEOPLE, "plan", "version")) {
      const all = ids((value.plan as JsonObject).zones);
      expect("zones" in value, where).toBe("role" in value);
      if (!("role" in value)) continue;
      expect(number(value, "version"), where).toBeGreaterThan(1);
      expect(all, where).toEqual(expect.arrayContaining(ids(value.zones)));
      if (value.role === "creator") expect(ids(value.zones), where).toEqual(all);
    }
    expect(values("getMyBuyingPlan")[0]?.value.version).toBe(1);
  });
});

describe("the offers that answer a plan (spec §7; T28, T29, T31, T73)", () => {
  const offers = () => objects(ALL, "maximum_xof", "places");

  it("are Plans d'offre by their own card, open or about to open, for what the plan wants", () => {
    for (const { where, value } of offers()) expect(["scheduled", "open"], where).toContain(value.state);
    for (const { where, value } of [...values("listBuyingPlanProposals"), ...values("listMyBuyingPlanProposals")])
      expect(value.total, where).toBe((value.items as unknown[]).length);
  });

  it("are the same, in the same order, for anyone and for someone signed in", () => {
    const [anyone] = values("listBuyingPlanProposals");
    for (const { where, value } of values("listMyBuyingPlanProposals").filter(({ value: { total } }) => total !== 0))
      expect(
        (value.items as JsonObject[]).map(({ campaign }) => campaign),
        where,
      ).toEqual(anyone?.value.items);
  });

  it("say whether the shop is in this buyer's zones for the plan, and only to someone who is in it (T18)", () => {
    const seen = new Map(values("listMyBuyingPlanProposals").map(({ where, value }) => [where, value]));
    const zones = ids(values("setBuyingPlanMembership")[0]?.value.zones);
    for (const item of seen.get("listMyBuyingPlanProposals/joined")?.items as JsonObject[]) {
      const { shop } = item.campaign as { shop: JsonObject };
      expect(item.in_my_zones).toBe(zones.includes((shop.zone as JsonObject).id as string));
    }
    for (const item of seen.get("listMyBuyingPlanProposals/not_in_it")?.items as JsonObject[])
      expect("in_my_zones" in item).toBe(false);
  });

  it("have their own prices, and never the one hoped for", () => {
    expect(own("listBuyingPlanProposals", "CampaignSummary")).not.toContain("desired_xof");
    for (const { where, value } of offers())
      expect(number(value, "provisional_xof"), where).toBeLessThanOrEqual(number(value, "maximum_xof"));
  });

  it("say where a buyer's own place stands, and « Tu participes » only once it's paid (T34)", () => {
    const seen = new Map(
      values("listMyBuyingPlanProposals").map(({ where, value }) => [where.split("/")[1], value.items as JsonObject[]]),
    );
    const places = (name: string) => seen.get(name)?.map(({ participation_state: state }) => state);
    expect(places("taking_part")).toEqual(["confirmed", undefined, undefined]);
    expect(places("paying")).toEqual(["paying", undefined, undefined]);
    expect(places("joined")).toEqual([undefined, undefined, undefined]);
    for (const items of seen.values())
      for (const { participation_state: state } of items) expect(state).not.toBe("ended");
  });
});

describe("what a shop reads (spec §8; T12, T65; ADR-112)", () => {
  it("counts people in its own zone, and in each of the plan's: none above all of them, and nothing to add up", () => {
    for (const { where, value } of branchPages()) {
      const here = (value.zone as JsonObject).id;
      const counts = value.zones as { zone: JsonObject; interested: number }[];
      expect(counts.find(({ zone }) => zone.id === here)?.interested, where).toBe(value.interested_here);
      // Never 0: the plan's creator is in each of its zones, and a 0 would tell every shop that they have bought (T9).
      for (const { interested } of counts) {
        expect(interested, where).toBeGreaterThan(0);
        expect(interested, where).toBeLessThanOrEqual(number(value, "interested"));
      }
    }
    const [first] = values("getBranchBuyingPlan");
    expect((first?.value.zones as JsonObject[]).map(({ interested }) => interested)).toEqual([38, 32, 26, 19]);
    expect(first?.value.interested).toBe(47);
  });

  it("has a product that fits in the branch, and its own offer as its one answer", () => {
    for (const { where, value, now } of branchPages()) {
      const matches = value.matches as JsonObject[];
      expect(matches.length, where).toBeGreaterThan(0);
      const answer = value.answer as JsonObject | undefined;
      if (answer === undefined) continue;
      expect(
        matches.map(({ campaign }) => (campaign as JsonObject | undefined)?.id),
        where,
      ).toContain(answer.campaign_id);
      expect((answer.answered_at as string) <= now, where).toBe(true);
      for (const { campaign } of matches)
        if (campaign !== undefined) expect((campaign as JsonObject).can_answer, where).toBe(false);
    }
    for (const { where, value, now } of branchPlans()) expect(now < (value.ends_at as string), where).toBe(true);
  });
});

describe("what Mon Bro reads (S05; spec §19; FQ186)", () => {
  it("counts the reports that wait, and has a reason for each decision", () => {
    for (const { where, value } of objects(STUDIO, "reports", "decisions")) {
      const reports = value.reports as JsonObject[];
      const waiting = reports.filter(({ state }) => state === "open").length;
      expect(value.open_reports, where).toBe(waiting);
      const live = (value.offers as JsonObject[]).filter(({ state }) =>
        ["scheduled", "open"].includes(state as string),
      );
      expect(value.proposals, where).toBe(live.length);
      const decisions = value.decisions as JsonObject[];
      const settled = decisions.reduce((sum, { reports_decided: some }) => sum + (some as number), 0);
      expect(settled, where).toBe(reports.length - waiting);
      if (value.state === "removed") expect(decisions[0]?.outcome, where).toBe("removed");
      for (const { reason } of decisions) expect((reason as string).length, where).toBeGreaterThan(0);
    }
    for (const { where, value } of objects(["listStudioBuyingPlanReports"], "reasons"))
      expect("outcome" in value, where).toBe(value.state === "decided");
  });

  it("names the Plans d'achat an offer answers, on the offer's own page", () => {
    const [answering] = objects(["getStudioCampaign"], "answers");
    expect(answering?.value.answers).toEqual([{ buying_plan_id: "pa_7Qm4Tz2Wc8", title: "Smart TV 43 pouces" }]);
  });
});
