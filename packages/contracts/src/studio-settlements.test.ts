// Stage 4's contract, part 3: Studio's payouts, the partner's statements, the differences and the
// corrections that settle them, and spec §33's measures (docs/plans/stage-4-contract.md). ./contract.test.ts
// holds every operation's rules; this file holds what's said of this money: who may read and move it, that
// nobody types an amount, and that the examples add up and agree with their own states and times.
import type { TSchema } from "typebox";
import Schema from "typebox/schema";
import { describe, expect, it } from "vitest";

import { errorsOf, type JsonObject } from "./document.ts";
import { document, enumOf, fieldsOf, isObject, objects, schemas, values } from "./examples.testing.ts";
import { SHOP_MONEY_EXAMPLES } from "./fixtures/shop-money.ts";
import { STUDIO_CORRECTION_CASES } from "./fixtures/studio-settlements.ts";
import { OPERATIONS } from "./operations/index.ts";
import { STUDIO_SETTLEMENT_OPERATIONS } from "./operations/studio-settlements.ts";
import {
  StudioCaseCorrectionProposal,
  StudioCorrectionDecision,
  StudioCorrectionProposal,
} from "./schemas/studio-corrections.ts";
import {
  StudioDifferenceProofs,
  StudioDifferenceReturn,
  StudioPayoutSend,
  StudioPayoutSendingRequest,
} from "./schemas/studio-settlements.ts";
import { StudioSupportCase } from "./schemas/support.ts";
import { unknownKeys } from "./strict.ts";

const IDS = STUDIO_SETTLEMENT_OPERATIONS.map((op) => op.id);
const at = (value: unknown) => Date.parse(value as string);
const num = (value: unknown) => value as number;
const list = (value: unknown) => value as JsonObject[];
const sum = (items: JsonObject[], field: string) => items.reduce((total, item) => total + num(item[field]), 0);
/** In our accounts' eyes: in is above zero, out below. */
const moved = (side: unknown) =>
  isObject(side) ? (side.direction === "in" ? 1 : -1) * num(side.amount_xof) * num(side.times) : 0;
const op = (id: string) => {
  const found = STUDIO_SETTLEMENT_OPERATIONS.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`${id} isn't declared`);
  return found;
};

describe("who reads and moves this money", () => {
  it("is finance and administration alone (spec §19, §32; FQ124, FQ127)", () => {
    expect(IDS).toEqual([
      "listStudioPayouts",
      "getStudioPayout",
      "listStudioHeldSales",
      "previewStudioPayouts",
      "sendStudioPayouts",
      "reconcileStudioPayout",
      "listStudioStatements",
      "getStudioStatement",
      "listStudioDifferences",
      "getStudioDifference",
      "reconcileStudioDifference",
      "followStudioDifference",
      "addStudioDifferenceProofs",
      "giveBackStudioDifference",
      "proposeStudioDifferenceCorrection",
      "proposeStudioCaseCorrection",
      "decideStudioCorrection",
      "getStudioMoneyHealth",
    ]);
    for (const each of STUDIO_SETTLEMENT_OPERATIONS) expect(each.studioRoles, each.id).toEqual(["finance", "admin"]);
  });

  it("sends, proposes and approves once per key, on the version read or the preview shown (T41, T54)", () => {
    const moving = [
      "sendStudioPayouts",
      "giveBackStudioDifference",
      "proposeStudioDifferenceCorrection",
      "proposeStudioCaseCorrection",
      "decideStudioCorrection",
    ];
    for (const id of moving) expect(op(id).idempotent, id).toBe(true);
    for (const id of moving.slice(1)) expect(op(id).versioned, id).toBe(true);
    // A sending names its preview, and a correction what it was shown to do: moved since, nothing happens.
    for (const id of ["sendStudioPayouts", "decideStudioCorrection"])
      expect(errorsOf(op(id)), id).toContain("PREVIEW_STALE");
  });

  it("takes no amount, account or sale to release from anyone (T43)", () => {
    for (const each of STUDIO_SETTLEMENT_OPERATIONS) {
      if (each.body === undefined) continue;
      const text = JSON.stringify(each.body);
      expect(text, each.id).not.toMatch(/_xof|amount"|"sale_id|"release|"phone|"number|"account/u);
    }
  });

  it("never carries the partner's raw message or file, a whole number, or anything of a buyer's (T9, T13, T56)", () => {
    for (const each of STUDIO_SETTLEMENT_OPERATIONS) {
      // The case's own page is whitelisted in contract.test.ts: it names its buyer's account, masked.
      if (each.id === "proposeStudioCaseCorrection") continue;
      for (const field of fieldsOf(each))
        expect(field, `${each.id} ${field}`).not.toMatch(
          /raw|payload|signature|checksum|phone|msisdn|payer|account_number|account_reference|buyer|budget|pickup_code/u,
        );
    }
  });

  it("keeps corrections, differences and Studio's payouts out of every other answer than Studio's", () => {
    const own =
      /^(StudioCorrection|CorrectionEffect|CorrectionOption|StudioDifference|DifferenceSide|DifferenceOurSide|StudioPayout|StudioHeldSale|StudioStatement|StudioMoneyHealth)/u;
    for (const each of OPERATIONS)
      if (fieldsOf(each).some((field) => own.test(field)))
        expect(each.studioRoles, `${each.id} isn't Studio's`).toBeDefined();
  });

  it("says of every record of money whether it's the simulated partner's (T44)", () => {
    for (const name of [
      "StudioPayoutSummary",
      "StudioPayout",
      "StudioHeldSale",
      "StudioPayoutSendingPreview",
      "StudioPayoutSending",
      "StudioStatementSummary",
      "StudioStatement",
      "StudioDifferenceSummary",
      "StudioDifference",
      "StudioCorrection",
      "StudioMoneyHealth",
      "StudioCaseShop",
    ])
      expect(schemas[name]?.required, name).toContain("simulated");
  });
});

describe("the links between Studio's pages of money", () => {
  it("name each record by one id and one reference, whichever page says it", () => {
    const named = new Map<string, string>();
    const pages = OPERATIONS.filter((each) => each.studioRoles?.includes("finance")).map((each) => each.id);
    let links = 0;
    for (const { where, value } of objects(pages, "id", "reference")) {
      const [id, reference] = [value.id as string, value.reference as string];
      expect(named.get(id) ?? reference, `${where} ${id}`).toBe(reference);
      named.set(id, reference);
      if (Object.keys(value).length <= 3) links += 1;
    }
    expect(links).toBeGreaterThan(20);
    expect(new Set(named.values()).size).toBe(named.size);
  });
});

describe("the payouts' examples", () => {
  const READS = [
    "listStudioPayouts",
    "getStudioPayout",
    "previewStudioPayouts",
    "sendStudioPayouts",
    "reconcileStudioPayout",
  ];
  const payouts = objects(READS, "prepared_at", "number_suffix");

  it("agree with their own state: paid only on the partner's word, sent and asked about only when they can be (T34, T41)", () => {
    expect(new Set(payouts.map(({ value }) => value.state))).toEqual(new Set(enumOf("PayoutState")));
    for (const { where, value } of payouts) {
      const said = (value.partner as JsonObject | undefined)?.status;
      expect(value.sent_at === undefined, `${where} sent_at`).toBe(value.state === "preparing");
      expect(value.paid_at === undefined, `${where} paid_at`).toBe(value.state !== "paid");
      expect(said === "confirmed", `${where} partner`).toBe(value.state === "paid");
      if (value.state === "refused") expect(said, where).toBe("failed");
      expect("trouble" in value, `${where} trouble`).toBe(value.state === "to_verify");
      expect("refusal" in value, `${where} refusal`).toBe(value.state === "refused");
      expect("refused_before" in value, `${where} refused_before`).toBe(value.state === "preparing");
      expect(at(value.account_verified_at), `${where} account`).toBeLessThan(at(value.prepared_at));
      if ("can_send" in value) {
        expect(value.can_send, `${where} can_send`).toBe(value.state === "preparing");
        expect(value.can_check, `${where} can_check`).toBe(value.state === "sent" || value.state === "to_verify");
      }
    }
  });

  it("add up: a payout is its sales less its fees, and the branch's four sums are what the partner holds", () => {
    const pages = payouts.filter(({ value }) => "lines" in value);
    expect(pages.length).toBeGreaterThan(5);
    for (const { where, value } of pages) {
      const lines = list(value.lines);
      expect(sum(lines, "amount_xof") - num(value.fees_xof), where).toBe(value.amount_xof);
      expect(lines.length, where).toBe(value.sales);
      const collected = lines.map((line) => at(line.collected_at));
      expect(collected, `${where} order`).toEqual([...collected].sort((a, b) => a - b));
      // Payable 48 hours after the pickup at the earliest (FQ125).
      for (const time of collected) expect(at(value.prepared_at) - time, where).toBeGreaterThanOrEqual(48 * 3_600_000);
      const money = value.branch_money as JsonObject;
      expect(
        num(money.ready_xof) + num(money.on_its_way_xof) + num(money.waiting_xof) + num(money.blocked_xof),
        `${where} branch_money`,
      ).toBe(money.at_partner_xof);
      expect(money.simulated, where).toBe(value.simulated);
      const onItsWay = value.state === "sent" || value.state === "to_verify";
      if (onItsWay) expect(num(money.on_its_way_xof), where).toBeGreaterThanOrEqual(num(value.amount_xof));
    }
  });

  it("pay one sale once, whatever became of its payout (T42)", () => {
    const paidIn = new Map<string, string>();
    for (const { where, value } of payouts.filter((one) => "lines" in one.value))
      for (const line of list(value.lines)) {
        expect(paidIn.get(line.sale_id as string) ?? value.id, `${where} ${line.reference as string}`).toBe(value.id);
        paidIn.set(line.sale_id as string, value.id as string);
      }
    expect(paidIn.size).toBeGreaterThan(4);
  });

  it("are the same payouts as their shop reads, word for word where both say it", () => {
    const theirs = objects(["listBranchPayouts", "getBranchPayout"], "prepared_at", "number_suffix").map(
      ({ value }) => value,
    );
    let compared = 0;
    for (const { where, value } of payouts)
      for (const shop of theirs.filter((one) => one.id === value.id && one.state === value.state)) {
        for (const field of [
          "reference",
          "amount_xof",
          "fees_xof",
          "sales",
          "network",
          "number_suffix",
          "prepared_at",
          "sent_at",
          "paid_at",
        ])
          expect(value[field], `${where} ${field}`).toEqual(shop[field]);
        compared += 1;
      }
    expect(compared).toBeGreaterThan(5);
  });

  it("send exactly what was previewed, and say who's left out and why", () => {
    const previews = values("previewStudioPayouts");
    for (const { where, value } of previews) {
      const going = list(value.payouts);
      expect(sum(going, "amount_xof"), where).toBe(value.total_xof);
      for (const one of going) expect(one.state, where).toBe("preparing");
      const left = list(value.left_out).map((one) => one.payout_id);
      expect(
        going.map((one) => one.id).filter((one) => left.includes(one)),
        where,
      ).toEqual([]);
      expect(at(value.expires_at) - at(value.server_time), where).toBe(600_000);
    }
    const [two, sent] = [previews[0]?.value, values("sendStudioPayouts")[0]?.value];
    expect(list(sent?.payouts).map((one) => [one.id, one.amount_xof, one.state])).toEqual(
      list(two?.payouts).map((one) => [one.id, one.amount_xof, "sent"]),
    );
    expect(sent?.total_xof).toBe(two?.total_xof);
  });
});

describe("money the partner refused before (S11; T34, T41)", () => {
  it("is counted while its payout is prepared, in the list, on its page and at the last look", () => {
    const counts = ["listStudioPayouts", "getStudioPayout", "previewStudioPayouts"].map((operation) =>
      objects([operation], "prepared_at", "refused_before").map(({ value }) => value.refused_before),
    );
    for (const each of counts) expect(new Set(each)).toEqual(new Set([0, 2]));
    const { refused_before: field } = schemas["StudioPayout"]?.properties as Record<string, JsonObject>;
    expect(field).toMatchObject({ type: "integer", minimum: 0 });
    // One sent by a server that doesn't count yet reads all the same.
    expect(schemas["StudioPayout"]?.required).not.toContain("refused_before");
  });

  it("names the last one refused on its own page alone, to ask the partner about it: prepared since, and collected two days before", () => {
    for (const { where, value } of objects(["listStudioPayouts", "previewStudioPayouts"], "refused_before"))
      expect(value, where).not.toHaveProperty("last_refused");
    const pages = objects(["getStudioPayout"], "refused_before", "lines");
    expect(pages.filter(({ value }) => "last_refused" in value)).toHaveLength(1);
    for (const { where, value } of pages) {
      const last = value.last_refused as JsonObject | undefined;
      expect(last !== undefined, where).toBe(num(value.refused_before) > 0);
      if (last === undefined) continue;
      expect(last.id, where).not.toBe(value.id);
      // Refused once a day at most: its first sale was ready that many mornings before.
      const [first] = list(value.lines);
      expect(at(value.prepared_at) - at(first?.collected_at), where).toBeGreaterThanOrEqual(
        (2 + num(value.refused_before)) * 24 * 3_600_000,
      );
    }
  });
});

describe("the sales not payable yet", () => {
  const sales = objects(["listStudioHeldSales"], "holds", "payment_id");

  it("give every reason and where it's followed, never a way to release one (T42, T43)", () => {
    expect(sales.length).toBeGreaterThan(5);
    const wholeBranch = (hold: JsonObject) =>
      ["account_not_verified", "shop_restricted"].includes(hold.reason as string);
    // What Mon Bro has still to put at the partner is one sum for all its losses, followed in no record of a sale's.
    const nowhere = (hold: JsonObject) => wholeBranch(hold) || hold.reason === "loss_to_cover";
    const reasons = new Set<unknown>();
    for (const { where, value, now } of sales) {
      const holds = list(value.holds);
      const own = holds.filter((hold) => !wholeBranch(hold));
      // What holds the whole branch counts once a sale's own time has come; a reason of its own, at once.
      const due = "payable_from" in value && at(value.payable_from) <= at(now);
      expect(value.state, where).toBe(own.length > 0 || (due && holds.length > 0) ? "held" : "waiting");
      const since = holds.map((hold) => at(hold.since));
      expect(since, `${where} order`).toEqual([...since].sort((a, b) => a - b));
      if (value.state === "held") expect(value.since, where).toBe(holds[0]?.since);
      for (const hold of holds) {
        reasons.add(hold.reason);
        expect("followed_in" in hold, `${where} ${hold.reason as string}`).toBe(!nowhere(hold));
        if ("until" in hold) expect(hold.reason, where).toBe("account_not_verified");
      }
      // Payable 48 hours after the pickup, or after a case decided for the shop when that's later (FQ125).
      expect("payable_from" in value, where).toBe("collected_at" in value);
      if ("collected_at" in value)
        expect(at(value.payable_from) - at(value.collected_at), where).toBeGreaterThanOrEqual(48 * 3_600_000);
    }
    expect(reasons).toEqual(
      new Set(["dispute", "partner_difference", "payment_reversed", "loss_to_cover", "account_not_verified"]),
    );
  });

  it("add up to what the partner holds for the branch, a payment taken back apart", () => {
    const pages = values("listStudioHeldSales").filter(({ value }) => "branch_money" in value);
    expect(pages.length).toBe(3);
    for (const { where, value } of pages) {
      const money = value.branch_money as JsonObject;
      const items = list(value.items);
      expect(new Set(items.map((one) => (one.branch as JsonObject).id)).size, where).toBe(1);
      expect(new Set([money.simulated, ...items.map((one) => one.simulated)]).size, where).toBe(1);
      const gone = (one: JsonObject) => list(one.holds).some((hold) => hold.reason === "payment_reversed");
      const of = (state: string) =>
        sum(
          items.filter((one) => one.state === state && !gone(one)),
          "amount_xof",
        );
      expect(of("held"), `${where} blocked`).toBe(money.blocked_xof);
      expect(of("waiting"), `${where} waiting`).toBe(money.waiting_xof);
      expect(
        num(money.ready_xof) + num(money.on_its_way_xof) + num(money.waiting_xof) + num(money.blocked_xof),
        where,
      ).toBe(money.at_partner_xof);
    }
  });

  it("are the shop's own blocked and waiting sums, sale by sale", () => {
    const shop = SHOP_MONEY_EXAMPLES.getBranchFinances?.some?.value as JsonObject;
    const all = list(values("listStudioHeldSales").find(({ where }) => where.endsWith("/all"))?.value.items);
    const mine = all.filter((one) => (one.branch as JsonObject).id === (shop.branch as JsonObject).id);
    const of = (state: string) =>
      sum(
        mine.filter((one) => one.state === state),
        "amount_xof",
      );
    expect(of("held")).toBe(shop.blocked_xof);
    expect(of("waiting")).toBe(shop.waiting_xof);
  });
});

describe("the statements' and differences' examples", () => {
  const READS = [
    "listStudioDifferences",
    "getStudioDifference",
    "reconcileStudioDifference",
    "followStudioDifference",
    "addStudioDifferenceProofs",
    "giveBackStudioDifference",
    "proposeStudioDifferenceCorrection",
  ];
  const differences = objects(READS, "gap_xof", "movement");
  const pages = differences.filter(({ value }) => "options" in value);

  it("balance on each side: opening, plus in, less out, with that day's corrections, is closing (spec §16)", () => {
    for (const { where, value } of objects(["getStudioStatement"], "partner", "ours", "lines")) {
      const [partner, ours] = [value.partner as JsonObject, value.ours as JsonObject];
      for (const side of [partner, ours])
        expect(num(side.opening_xof) + num(side.in_xof) - num(side.out_xof) + num(side.corrections_xof), where).toBe(
          side.closing_xof,
        );
      expect(partner.corrections_xof, where).toBe(0);
      expect(num(partner.opening_xof) - num(ours.opening_xof), where).toBe(value.opening_gap_xof);
      expect(num(partner.closing_xof) - num(ours.closing_xof), where).toBe(value.gap_xof);
    }
    // One day opens as the day before closed, on each side, its gap with it.
    const [day7, day8] = ["differs", "agrees"].map(
      (name) => values("getStudioStatement").find(({ where }) => where.endsWith(`/${name}`))?.value,
    );
    for (const side of ["partner", "ours"])
      expect((day8?.[side] as JsonObject).opening_xof, side).toBe((day7?.[side] as JsonObject).closing_xof);
    expect(day8?.opening_gap_xof).toBe(day7?.gap_xof);
    for (const { where, value } of objects(
      ["listStudioStatements", "getStudioStatement", "getStudioMoneyHealth"],
      "same",
      "lines",
    )) {
      const [shown, open] = [num(value.differences), num(value.open_differences)];
      expect(open, where).toBeLessThanOrEqual(shown);
      if (value.state === "checking") continue;
      expect(value.state, where).toBe(shown === 0 ? "agrees" : open === 0 ? "settled" : "differs");
      expect(num(value.same), where).toBeLessThanOrEqual(num(value.lines));
      // Nothing on either side lacks its equal.
      if (value.state === "agrees") expect(value.same, where).toBe(value.lines);
    }
  });

  it("show both sides as their kind says, and the gap they make", () => {
    expect(new Set(differences.map(({ value }) => value.kind))).toEqual(new Set(enumOf("DifferenceKind")));
    for (const { where, value } of differences) {
      expect("ours" in value, `${where} ours`).toBe(value.kind !== "partner_only");
      expect("partner" in value, `${where} partner`).toBe(value.kind !== "ours_only");
      expect(moved(value.partner) - moved(value.ours), `${where} gap`).toBe(value.gap_xof);
      expect(value.gap_xof, where).not.toBe(0);
      expect("settled_by" in value && "settled_at" in value, where).toBe(
        "options" in value && value.state === "settled",
      );
      const times = [value.ours, value.partner].flatMap((side) => (isObject(side) ? [num(side.times)] : []));
      expect(Math.max(...times) > 1, `${where} times`).toBe(value.kind === "twice");
      const blocks = list(value.blocks);
      if (value.state === "settled") expect(blocks, where).toEqual([]);
      // One sale; or every sale of a payout refused, that the partner seems to have paid (T41).
      if (value.movement !== "payout") expect(blocks.length, where).toBeLessThanOrEqual(1);
      else if (value.state !== "settled") expect(blocks.length > 0, where).toBe(value.kind === "partner_only");
    }
  });

  it("say what came in or left with no line: a day that didn't begin as the one before had ended (T40)", () => {
    const page = (operation: string, name: string) =>
      values(operation).find(({ where }) => where.endsWith(`/${name}`))?.value ?? {};
    const [before, day] = [page("getStudioStatement", "agrees"), page("getStudioStatement", "off_statement")];
    const its = page("getStudioDifference", "off_statement");
    const [closed, opened] = [before.partner as JsonObject, day.partner as JsonObject];
    expect([num(opened.opening_xof) - num(closed.closing_xof), day.off_statement_xof]).toEqual([
      its.gap_xof,
      its.gap_xof,
    ]);
    expect(day.opening_gap_xof).toBe(num(before.gap_xof) + num(its.gap_xof));
    expect([its.statement_id, its.day]).toEqual([day.id, day.day]);
    const all = differences.filter(({ value }) => value.movement === "off_statement");
    expect(all).toHaveLength(4);
    for (const { where, value } of all) {
      expect([value.kind, value.blocks], where).toEqual(["partner_only", []]);
      // The partner named nothing, and nothing of ours is asked about.
      expect("reference" in (value.partner as JsonObject), where).toBe(false);
      for (const about of ["payment", "refund", "payout"]) expect(about in value, `${where} ${about}`).toBe(false);
      expect(value.can_check, where).toBe(false);
    }
    // The account's first day alone should have begun with nothing: no statement is of an earlier one.
    const first = page("getStudioDifference", "off_statement_first");
    expect(differences.filter(({ value }) => "first_day" in value).map(({ value }) => value)).toEqual([first]);
    const days = values("listStudioStatements").flatMap(({ value }) => list(value.items).map((one) => at(one.day)));
    expect(at(first.day)).toBeLessThan(Math.min(...days));
  });

  it("hold every sale of a payout refused and then found paid, so it isn't paid twice", () => {
    const page = values("getStudioDifference").find(({ where }) => where.endsWith("/paid_after_refusal"))?.value;
    const refused = values("getStudioPayout").find(({ where }) => where.endsWith("/refused"))?.value;
    expect((page?.payout as JsonObject).id).toBe(refused?.id);
    expect((page?.partner as JsonObject).amount_xof).toBe(refused?.amount_xof);
    expect(list(page?.blocks).map((sale) => [sale.sale_id, sale.share_xof])).toEqual(
      list(refused?.lines).map((line) => [line.sale_id, line.amount_xof]),
    );
  });

  it("offer a correction only while the difference is open, and one at a time", () => {
    expect(new Set(pages.map(({ value }) => value.state))).toEqual(new Set(["open", "correction_proposed", "settled"]));
    for (const { where, value } of pages) {
      const waiting = list(value.corrections).filter((one) => one.state === "proposed");
      expect(waiting.length, where).toBe(value.state === "correction_proposed" ? 1 : 0);
      if (value.state !== "open" || "options_wait_for" in value) expect(value.options, where).toEqual([]);
      // Money goes back only where it came in, and only what no order holds: what the partner has above what we
      // recorded, all of it when we recorded nothing (T35, T39).
      const ours = value.ours as JsonObject | undefined;
      const unheld = moved(value.partner) - (ours?.recorded === true ? moved(ours) : 0);
      // Taken twice, the second is a payment of its own, already going back by the rule (F12).
      if (value.movement === "payment" && value.state === "open" && unheld > 0 && value.kind !== "twice")
        expect(value.give_back_xof, where).toBe(unheld);
      else expect("give_back_xof" in value, where).toBe(false);
      for (const step of list(value.history).filter((one) => one.kind === "given_back"))
        expect(step.amount_xof, where).toBe(unheld);
      expect(value.settled_by === "correction", where).toBe(
        list(value.corrections).some((one) => one.state === "approved"),
      );
      if (value.state === "settled") expect(value.can_check, where).toBe(false);
      const steps = list(value.history).map((step) => at(step.at));
      expect(steps, `${where} history`).toEqual([...steps].sort((a, b) => a - b));
    }
  });

  it("offer, of the corrections, those that the plan's table gives each case, and no other", () => {
    // docs/plans/stage-4-contract.md section 3, "How a difference ends". `more`: more left than our side says.
    const may = (value: JsonObject): string[] => {
      const ours = value.ours as JsonObject | undefined;
      const [kind, movement] = [value.kind as string, value.movement as string];
      const less =
        kind === "ours_only" || (kind === "amount" && Math.abs(moved(value.partner)) < Math.abs(moved(ours)));
      const out = (value.partner as JsonObject | undefined)?.direction === "out";
      switch (movement) {
        case "payment":
          if (ours?.recorded === false) return less ? [] : ["match_payment"];
          return less ? ["keep_ours"] : [];
        case "taken_back":
        case "shop_return":
          return less ? ["keep_ours"] : [];
        case "refund":
        case "payout":
          if (less || kind === "partner_only") return ["keep_ours"];
          return kind === "twice" ? ["keep_ours", "loss"] : ["keep_ours", "loss", "partner_fee"];
        default:
          // Of nothing of ours. Or our side alone, while our accounts may count it already.
          if (list(value.options).length === 1) return ["keep_ours"];
          if (out) return ["keep_ours", "loss", "partner_fee"];
          // Nothing of what came in while something else may explain it.
          return list(value.options).length === 0 ? [] : ["keep_ours", "own_money"];
      }
    };
    let offered = 0;
    for (const { where, value } of pages.filter((one) => one.value.state === "open")) {
      if ("options_wait_for" in value) continue;
      expect(
        list(value.options)
          .map((one) => one.kind as string)
          .sort((a, b) => a.localeCompare(b)),
        where,
      ).toEqual(may(value));
      offered += list(value.options).length;
    }
    expect(offered).toBeGreaterThan(10);
  });

  it("say what would still hold a sale they free: its other reasons, whole (T42)", () => {
    const held = objects(["listStudioHeldSales"], "holds", "payment_id");
    let compared = 0;
    for (const { where, value, now } of pages)
      for (const one of list(value.options))
        for (const sale of list((one.effect as JsonObject).frees)) {
          const same = held.find(
            (other) => other.value.sale_id === sale.sale_id && other.now.slice(0, 10) === now.slice(0, 10),
          );
          if (same === undefined) continue;
          const others = list(same.value.holds).filter(
            (hold) => (hold.followed_in as JsonObject | undefined)?.id !== value.id,
          );
          expect(sale.still_held_by, where).toEqual(others.map((hold) => hold.reason));
          compared += 1;
        }
    expect(compared).toBeGreaterThan(5);
  });

  it("work out each correction's sums, which its kind explains whole (T43)", () => {
    const effects = [
      ...pages.flatMap(({ where, value }) =>
        list(value.options).map((one) => ({ where, one, value, gap: Math.abs(num(value.gap_xof)) })),
      ),
      ...[STUDIO_CORRECTION_CASES.open, STUDIO_CORRECTION_CASES.part, STUDIO_CORRECTION_CASES.part_borne].flatMap(
        ({ money }) =>
          list(money.correction_options).map((one) => ({
            where: "case",
            one,
            value: undefined,
            // Whatever was taken back, but what its shop bears already.
            gap:
              money.taken_back_xof -
              sum(
                list(money.corrections).map(({ effect }) => effect as JsonObject),
                "shop_loses_xof",
              ),
          })),
      ),
    ];
    expect(new Set(effects.map(({ one }) => one.kind))).toEqual(new Set(enumOf("CorrectionKind")));
    for (const { where: page, one, value, gap } of effects) {
      const where = `${page} ${one.kind as string}`;
      const effect = one.effect as JsonObject;
      const of = (field: string) => num(effect[`${field}_xof`]);
      const [ours, partner] = [value?.ours as JsonObject | undefined, value?.partner as JsonObject | undefined];
      const sums = [of("amount"), of("refund"), of("shop_loses") + of("shop_owes") + of("left"), of("lost")];
      // Every franc it's about goes somewhere, once. An order's payment is about all that came: what was asked,
      // and the rest goes back (spec §13).
      const matched = num(partner?.amount_xof ?? 0);
      const expected: Record<string, number[]> = {
        keep_ours: [0, 0, 0, 0],
        match_payment: [matched, matched - num(ours?.amount_xof ?? 0), 0, 0],
        partner_fee: [gap, 0, 0, 0],
        loss: [gap, 0, 0, gap],
        own_money: [gap, 0, 0, 0],
        shop_bears: [gap, 0, gap, 0],
      };
      expect(sums, where).toEqual(expected[one.kind as string]);
      expect("order" in effect, where).toBe(one.kind === "match_payment");
      // Who bears a payment taken back is its case's; only money out is a fee or a loss of a difference's.
      expect(value === undefined || one.kind !== "shop_bears", where).toBe(true);
      if (value !== undefined && (one.kind === "partner_fee" || one.kind === "loss"))
        expect(partner?.direction, where).toBe("out");
      // And only money in, about nothing of ours, is Mon Bro's own (FQ149).
      if (one.kind === "own_money") expect([partner?.direction, ours], where).toEqual(["in", undefined]);
      // Ours are kept only on the partner's written answer, and money that no line says is nothing without it either; nor
      // is Mon Bro's own without what shows where it came from.
      const onAnswer = ["keep_ours", "own_money"].includes(one.kind as string) || value?.movement === "off_statement";
      expect(one.needs_proof, where).toBe(onAnswer && list(value?.proofs).length === 0);
      if (one.kind === "match_payment") {
        expect(ours?.recorded, where).toBe(false);
        expect(of("refund"), where).toBeGreaterThanOrEqual(0);
      }
      // It frees what the difference holds, and nothing else (F13).
      if (value !== undefined)
        expect(
          list(effect.frees).map((sale) => [sale.sale_id, sale.share_xof]),
          where,
        ).toEqual(list(value.blocks).map((sale) => [sale.sale_id, sale.share_xof]));
    }
  });

  it("have two people in a correction, and its decision's words only once it's decided (FQ127)", () => {
    const corrections = [
      ...objects([...READS, "decideStudioCorrection", "proposeStudioCaseCorrection"], "proposed_at", "effect"),
      ...[STUDIO_CORRECTION_CASES.settled, STUDIO_CORRECTION_CASES.part_lost].flatMap(({ money }) =>
        list(money.corrections).map((value) => ({ where: "case", value })),
      ),
    ];
    expect(corrections.length).toBeGreaterThan(5);
    for (const { where, value } of corrections) {
      const decided = value.state === "approved" || value.state === "refused";
      for (const field of ["decided_by", "decided_at", "decision_note"])
        expect(field in value, `${where} ${field}`).toBe(decided);
      if (value.state === "approved")
        expect((value.decided_by as JsonObject).user_id, where).not.toBe((value.by as JsonObject).user_id);
      if (decided) expect(at(value.decided_at), where).toBeGreaterThan(at(value.proposed_at));
      if (value.can_approve === true) expect(value.state, where).toBe("proposed");
      expect("difference_id" in value, where).toBe(!("case_id" in value));
      expect("shop_message" in value, where).toBe("case_id" in value);
    }
  });

  it("add up to what À traiter and the measures count (spec §33)", () => {
    const health = values("getStudioMoneyHealth")[0]?.value;
    const items = (id: string, example: string) =>
      list(values(id).find(({ where }) => where.endsWith(`/${example}`))?.value.items);
    expect(items("listStudioPayouts", "to_send").length).toBe(health?.payouts_to_send);
    expect(items("listStudioHeldSales", "held").length).toBe(health?.held_sales);
    const open = items("listStudioDifferences", "open");
    expect(open.length).toBe(health?.open_differences);
    expect((health?.oldest_open_difference as JsonObject).id).toBe(open[0]?.id);
    const statements = values("listStudioStatements")[0]?.value;
    expect(health?.last_statement).toEqual(list(statements?.items)[0]);
    expect((statements?.missing_days as string[]).length).toBe(health?.missing_statements);
  });
});

describe("a payment taken back, in its case (spec §17; FQ127)", () => {
  const check = Schema.Compile(StudioSupportCase);
  it.each(Object.entries(STUDIO_CORRECTION_CASES))(
    "answers `%s` by the case's own schema, with nothing outside it",
    (_, value) => {
      expect(check.Check(value), JSON.stringify(check.Errors(value))).toBe(true);
      expect(unknownKeys(document, { $ref: "#/components/schemas/StudioSupportCase" }, value)).toEqual([]);
    },
  );

  it("leaves open what the shop can't bear, and waits for the partner first (ADR-077)", () => {
    const { part, waits } = STUDIO_CORRECTION_CASES;
    const { money } = part;
    expect(money.received_xof - money.confirmed_back_xof).toBe(money.order.share.amount_xof);
    const [bears] = money.correction_options;
    expect(bears?.effect).toMatchObject({ shop_loses_xof: money.order.share.amount_xof, left_xof: 500 });
    expect(bears?.effect.frees).toEqual([]);
    expect(waits.money.correction_options).toEqual([]);
    expect(waits.money.options_wait_for.kind).toBe("payout");
  });

  it("moves nothing while it's proposed; approved, the share is the shop's no more, and the case reads who bears it", () => {
    const { open, proposed, settled } = STUDIO_CORRECTION_CASES;
    expect(proposed.money.order.share).toEqual(open.money.order.share);
    expect(proposed.money).not.toHaveProperty("decision");
    expect([settled.money.decision, settled.resolution.decision]).toEqual(["loss_to_shop", "loss_to_shop"]);
    expect(settled.money.order.share).toEqual({ amount_xof: 0, state: "none", reasons: [] });
    expect(settled.resolution.message).toBe(settled.money.corrections[0]?.shop_message);
    // Support reads the resolution, and none of the correction: its reasons may quote the partner.
    expect(settled.resolution.reason).toBe(settled.money.corrections[0]?.reference);
    expect(settled.resolution.decided_at).toBe(settled.money.corrections[0]?.decided_at);
  });

  it("goes on for what the shop never had, until a loss of the rest ends it; the shop's part stays its own", () => {
    const { part_borne: borne, part_lost: over } = STUDIO_CORRECTION_CASES;
    const [shops] = borne.money.corrections;
    expect(borne).not.toHaveProperty("resolution");
    expect(borne.money.decision).toBe("loss_to_shop");
    expect(borne.money.correction_options.map(({ kind }) => kind)).toEqual(["loss"]);
    expect(borne.money.correction_options[0]?.effect.amount_xof).toBe(shops?.effect.left_xof);
    // What each says to the shop is one step of the case.
    expect(borne.history.at(-1)).toMatchObject({ kind: "shop_message", text: shops?.shop_message });
    const [rest] = over.money.corrections;
    expect(over.history.at(-1)).toMatchObject({ kind: "resolved", text: rest?.shop_message });
    expect(over.resolution).toMatchObject({
      ...{ decision: "loss_to_shop", message: rest?.shop_message, reason: rest?.reference },
    });
  });
});

describe("the commands", () => {
  const accepts = (schema: TSchema, value: unknown) => Schema.Compile(schema).Check(value);

  it("send a preview, and nothing else", () => {
    expect(accepts(StudioPayoutSend, { preview_id: "prv_1" })).toBe(true);
    for (const more of [{ payout_ids: ["pyo_1"] }, { amount_xof: 1 }, { force: true }])
      expect(accepts(StudioPayoutSend, { preview_id: "prv_1", ...more }), JSON.stringify(more)).toBe(false);
    expect(accepts(StudioPayoutSendingRequest, { payout_ids: ["a", "b"] })).toBe(true);
    for (const ids of [[], ["a", "a"], Array.from({ length: 101 }, (_, i) => `p${String(i)}`)])
      expect(accepts(StudioPayoutSendingRequest, { payout_ids: ids }), String(ids.length)).toBe(false);
  });

  it("propose a kind with its reason, and never a sum; decide with words", () => {
    const proposal = { kind: "partner_fee", reason: "Écrit par le partenaire." };
    expect(accepts(StudioCorrectionProposal, proposal)).toBe(true);
    expect(accepts(StudioCorrectionProposal, { kind: "partner_fee" })).toBe(false);
    expect(accepts(StudioCorrectionProposal, { ...proposal, kind: "release" })).toBe(false);
    expect(accepts(StudioCorrectionProposal, { ...proposal, amount_xof: 500 })).toBe(false);
    const bears = { kind: "shop_bears", reason: "Polo remis.", shop_message: "Reste à votre charge." };
    expect(accepts(StudioCaseCorrectionProposal, bears)).toBe(true);
    expect(accepts(StudioCaseCorrectionProposal, { ...bears, shop_message: undefined })).toBe(false);
    expect(accepts(StudioCaseCorrectionProposal, { ...bears, kind: "partner_fee" })).toBe(false);
    expect(accepts(StudioCorrectionDecision, { decision: "approve", note: "Vu." })).toBe(true);
    expect(accepts(StudioCorrectionDecision, { decision: "approve" })).toBe(false);
    expect(accepts(StudioDifferenceReturn, { reason: "Aucune demande." })).toBe(true);
    expect(accepts(StudioDifferenceReturn, { reason: "Aucune demande.", amount_xof: 4_000 })).toBe(false);
    for (const kind of ["give_back", "shop_bears", "use_partner"])
      expect(accepts(StudioCorrectionProposal, { ...proposal, kind }), kind).toBe(false);
    expect(accepts(StudioDifferenceProofs, { proof_upload_ids: ["upl_1"], note: "Réponse écrite." })).toBe(true);
    expect(accepts(StudioDifferenceProofs, { proof_upload_ids: [], note: "Réponse écrite." })).toBe(false);
  });
});
