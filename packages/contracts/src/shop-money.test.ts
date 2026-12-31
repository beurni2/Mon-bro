// Stage 4's money in the contract, part 2 (docs/plans/stage-4-contract.md): a shop's money, its payouts, the
// account that receives them, its cases, and the same cases in Studio. Who reads what, which states and
// words go together, and that every example adds up. The rules every operation follows are in
// contract.test.ts. Sources: spec §12, §16 to §19, §32; T7, T9, T13, T14, T32, T34, T42, T43; FQ71, FQ125,
// FQ128, FQ129.
import type { TSchema } from "typebox";
import Schema from "typebox/schema";
import { describe, expect, it } from "vitest";

import { errorsOf, type JsonObject } from "./document.ts";
import { document, enumOf, fieldsOf, isObject, objects, schemas, values } from "./examples.testing.ts";
import { PAYMENT_CASES, without } from "./fixtures/payments.ts";
import { PURCHASE_CASES } from "./fixtures/purchase-cases.ts";
import { STUDIO_MONEY_CASES } from "./fixtures/studio-cases.ts";
import type { Operation } from "./operation.ts";
import { SHOP_MONEY_OPERATIONS } from "./operations/shop-money.ts";
import { SUPPORT_OPERATIONS } from "./operations/support.ts";
import {
  BranchCaseAppeal,
  BranchCaseCreate,
  BranchCaseMessageCreate,
  BranchCaseSummary,
} from "./schemas/shop-cases.ts";
import { PayoutAccountChange } from "./schemas/shop-money.ts";
import * as studio from "./schemas/support.ts";
import { unknownKeys } from "./strict.ts";

const SHOP = SHOP_MONEY_OPERATIONS.map((op) => op.id);
const CASE_COMMANDS = [
  "writeToStudioCaseShop",
  "promiseStudioCaseNews",
  "addStudioCaseProofs",
  "previewStudioCaseDecision",
  "decideStudioCase",
  "answerStudioShopAppeal",
  "createStudioProofUpload",
  "getStudioProofUpload",
];
const shopOp = (id: string): Operation => {
  const op = SHOP_MONEY_OPERATIONS.find((candidate) => candidate.id === id);
  if (!op) throw new Error(`${id} isn't declared`);
  return op;
};
const at = (value: unknown) => Date.parse(value as string);
const xof = (rows: unknown) => (rows as JsonObject[]).reduce((sum, row) => sum + (row.amount_xof as number), 0);
const HOUR = 3_600_000;

describe("the shop's money operations (spec §12, §18, §32)", () => {
  it("are twelve, each naming the branch or the shop it reads, and none pays out, gives back or releases a sum (T20, T43)", () => {
    expect(SHOP).toEqual([
      "getBranchFinances",
      "listBranchBlockedSales",
      "listBranchPayouts",
      "getBranchPayout",
      "getPayoutAccount",
      "requestPayoutAccountCode",
      "changePayoutAccount",
      "listBranchCases",
      "createBranchCase",
      "getBranchCase",
      "addBranchCaseMessage",
      "appealBranchCase",
    ]);
    for (const op of SHOP_MONEY_OPERATIONS) {
      expect(op.path, op.id).toMatch(
        /^\/v1\/(?:branches\/\{branch_id\}|merchants\/\{merchant_id\})\/(?:finances|blocked-sales|payouts|payout-account|support-cases)/u,
      );
      expect([op.public, op.studioRoles], op.id).toEqual([undefined, undefined]);
      expect(errorsOf(op), op.id).toEqual(expect.arrayContaining(["FORBIDDEN", "NOT_FOUND", "UNAUTHENTICATED"]));
    }
    expect(SHOP_MONEY_OPERATIONS.filter((op) => op.method !== "get").map((op) => op.id)).toEqual([
      "requestPayoutAccountCode",
      "changePayoutAccount",
      "createBranchCase",
      "addBranchCaseMessage",
      "appealBranchCase",
    ]);
  });

  it("are carried out once however often they're sent: every command but the code's has a key (T54)", () => {
    const commands = [...SHOP_MONEY_OPERATIONS, ...SUPPORT_OPERATIONS.filter((op) => CASE_COMMANDS.includes(op.id))]
      .filter((op) => op.method !== "get" && !op.idempotent)
      .map((op) => op.id);
    // A code replaces the one before, and a preview changes nothing.
    expect(commands).toEqual(["requestPayoutAccountCode", "previewStudioCaseDecision"]);
  });

  it("take no amount from anyone, a shop or Studio: every sum is the server's (T32, T43)", () => {
    const fields = (schema: unknown): string[] => {
      if (Array.isArray(schema)) return schema.flatMap(fields);
      if (!isObject(schema)) return [];
      const own = isObject(schema.properties) ? Object.entries(schema.properties) : [];
      return [
        ...own.flatMap(([key, child]) => [key, ...fields(child)]),
        ...fields(schema.oneOf),
        ...fields(schema.anyOf),
      ];
    };
    const taking = [...SHOP_MONEY_OPERATIONS, ...SUPPORT_OPERATIONS.filter((op) => CASE_COMMANDS.includes(op.id))];
    expect(taking.length).toBe(20);
    for (const op of taking)
      for (const field of fields(JSON.parse(JSON.stringify(op.body ?? {}))))
        expect(field, `${op.id}.${field}`).not.toMatch(/amount|xof|price|total|sum/u);
  });

  it("give Studio's decisions to administration alone, and the rest to those who work the case (FQ71)", () => {
    const roles = (id: string) => SUPPORT_OPERATIONS.find((op) => op.id === id)?.studioRoles;
    for (const id of ["previewStudioCaseDecision", "decideStudioCase", "answerStudioShopAppeal"])
      expect(roles(id), id).toEqual(["admin"]);
    for (const id of CASE_COMMANDS.filter((each) => !/Decision|decide|answer/u.test(each)))
      expect(roles(id), id).toEqual(["support", "finance", "admin"]);
  });
});

describe("what a shop reads (T9, T13)", () => {
  const of = (schema: string, fields: string[]) => fields.map((field) => `${schema}.${field}`);
  const branch = [...of("BranchRef", ["id", "merchant_id", "name", "zone"]), ...of("ZoneRef", ["id", "name"])];
  const payout = [
    "id",
    "reference",
    "simulated",
    "state",
    "amount_xof",
    "fees_xof",
    "sales",
    "network",
    "number_suffix",
    "prepared_at",
    "sent_at",
    "paid_at",
  ];
  const account = [
    ...of("PayoutAccountView", ["simulated", "account", "networks", "holders", "server_time"]),
    ...of("PayoutAccount", [
      "network",
      "number_suffix",
      "holder",
      "state",
      "changed_at",
      "verified_at",
      "payouts_wait_until",
    ]),
    ...of("PayoutNetwork", ["id", "name"]),
  ];
  const shared = [
    "id",
    "reference",
    "kind",
    "state",
    "branch",
    "simulated",
    "problem",
    "sale",
    "payout",
    "held_xof",
    "debt",
    "question",
    "opened_at",
    "updated_at",
  ];
  const debt = of("BranchDebt", ["reference", "sale_reference", "owed_xof", "left_xof", "returned_at"]);
  const inside = [
    ...branch,
    ...of("BranchCaseSale", [
      "sale_id",
      "reference",
      "product_title",
      "condition",
      "quantity",
      "final_price_xof",
      "share_xof",
      "at_counter_xof",
      "collected_at",
    ]),
    ...of("BranchCasePayout", ["payout_id", "reference", "state", "amount_xof"]),
    ...debt,
    ...of("BranchCaseQuestion", ["text", "asked_at", "answer_by", "waits", "late", "answered_at"]),
  ];
  const page = [
    ...of("BranchCase", [
      ...shared,
      "statement",
      "evidence",
      "history",
      "decision",
      "appeal",
      "can_add",
      "can_appeal",
      "server_time",
    ]),
    ...inside,
    ...of("PrivatePhoto", ["id", "url", "small_url", "url_expires_at"]),
    ...of("BranchCaseEvent", ["kind", "at", "text", "photos"]),
    ...of("BranchCaseDecision", ["outcome", "message", "decided_at", "not_paid_xof"]),
    ...of("BranchCaseAppealView", ["statement", "sent_at", "answer", "answered_at"]),
  ];
  const whitelist: Record<string, string[]> = {
    getBranchFinances: [
      ...of("BranchFinances", [
        "branch",
        "simulated",
        "currency",
        "at_partner_xof",
        "ready_xof",
        "on_its_way_xof",
        "waiting_xof",
        "blocked_xof",
        "blocked_for_all",
        "paid_out_xof",
        "undecided_xof",
        "to_give_back_xof",
        "to_return_xof",
        "debts",
        "server_time",
      ]),
      ...branch,
      ...debt,
    ],
    listBranchBlockedSales: [
      ...of("BranchBlockedSalePage", ["items", "next_cursor", "server_time"]),
      ...of("BranchBlockedSale", [
        "sale_id",
        "reference",
        "simulated",
        "product_title",
        "quantity",
        "amount_xof",
        "collected_at",
        "reasons",
        "blocked_since",
        "case_id",
      ]),
    ],
    listBranchPayouts: [
      ...of("BranchPayoutPage", ["items", "next_cursor", "server_time"]),
      ...of("BranchPayoutSummary", payout),
    ],
    getBranchPayout: [
      ...of("BranchPayout", [...payout, "currency", "lines", "case_id", "server_time"]),
      ...of("BranchPayoutSale", ["sale_id", "reference", "product_title", "quantity", "amount_xof", "collected_at"]),
    ],
    getPayoutAccount: account,
    requestPayoutAccountCode: of("PayoutAccountCode", [
      "challenge_id",
      "phone_suffix",
      "expires_at",
      "resend_available_at",
      "server_time",
    ]),
    changePayoutAccount: account,
    listBranchCases: [
      ...of("BranchCasePage", ["items", "next_cursor", "server_time"]),
      ...of("BranchCaseSummary", shared),
      ...inside,
    ],
    createBranchCase: page,
    getBranchCase: page,
    addBranchCaseMessage: page,
    appealBranchCase: page,
  };

  it("is its own sales, payouts, account and cases, only through their own fields, at every depth", () => {
    expect(Object.keys(whitelist)).toEqual(SHOP);
    for (const [id, fields] of Object.entries(whitelist)) expect(fieldsOf(shopOp(id)), id).toEqual([...fields].sort());
  });

  it("is never its customer, their case, their payment, nor the partner's reference", () => {
    for (const op of SHOP_MONEY_OPERATIONS)
      for (const field of fieldsOf(op))
        expect(field, `${op.id} ${field}`).not.toMatch(
          /^Studio|^Support|buyer|customer|payer|payment|holder_name|provider|partner_ref|assignee|operator|\.by$|\.reason$/u,
        );
    // The same in the examples: nothing the customer wrote, no reference or id of theirs, no other shop's.
    const { asked, shop_owes, refund_missing } = STUDIO_MONEY_CASES;
    const theirs = [asked, shop_owes, refund_missing].flatMap((each) => [
      each.id,
      each.reference,
      each.statement,
      each.account.account_id,
      each.account.reference,
      each.money.payment_id,
      each.money.payment_reference,
      ...each.evidence.map((one) => (one as JsonObject).id as string),
    ]);
    expect(theirs.length).toBeGreaterThan(20);
    for (const id of SHOP)
      for (const { where, value } of values(id))
        for (const word of theirs) expect(JSON.stringify(value), `${where}: ${word}`).not.toContain(word);
  });

  it("says a hold's reason and a problem in words of its own: never the customer's, and never that they wrote any", () => {
    expect(enumOf("BranchHoldReason")).toEqual([
      "dispute",
      "partner_difference",
      "account_not_verified",
      "shop_restricted",
      "refund_open",
    ]);
    expect(enumOf("BranchCaseProblem")).toEqual(["not_supplied", "asked_more", "defective", "different"]);
    expect(enumOf("BranchCaseEventKind")).toEqual([
      "opened",
      "taken",
      "question",
      "message",
      "answer",
      "decided",
      "reopened",
      "appealed",
      "appeal_answered",
    ]);
    // A shop has an exact word for each state, as the app gives it, and a buyer never reads a step of the shop's.
    expect(enumOf("BranchCaseState")).toEqual(["open", "in_review", "resolved", "appealed"]);
    expect(enumOf("SupportEventKind")).toEqual([
      "opened",
      "evidence_added",
      "buyer_message",
      "taken",
      "support_message",
      "resolved",
      "appealed",
      "appeal_answered",
    ]);
    // A finance role reads why a sale is blocked, and has no way into its case (FQ71).
    const finance = values("listBranchBlockedSales").find(({ where }) => where.endsWith("/finance"));
    expect((finance?.value.items as JsonObject[]).filter((item) => "case_id" in item)).toEqual([]);
    // A step the shop didn't write and Mon Bro didn't write to it carries no words.
    for (const { where, value } of objects(SHOP, "history"))
      for (const step of value.history as JsonObject[]) {
        const quiet =
          ["taken", "reopened"].includes(step.kind as string) || (step.kind === "opened" && !("statement" in value));
        expect("text" in step || "photos" in step, `${where} ${step.kind as string}`).toBe(!quiet);
      }
  });

  it("is told of every record whether it's the simulated partner's (T44)", () => {
    for (const name of [
      "BranchFinances",
      "BranchBlockedSale",
      "BranchPayoutSummary",
      "BranchPayout",
      "BranchCaseSummary",
      "BranchCase",
      "StudioCaseMoney",
      "StudioCaseDecisionPreview",
    ])
      expect(schemas[name]?.required, name).toContain("simulated");
    expect(schemas.PayoutAccountView?.required).toContain("simulated");
    for (const { where, value } of objects([...SHOP, ...CASE_COMMANDS], "simulated"))
      expect(value.simulated, where).toBe(true);
  });
});

describe("a shop's money adds up (T32, T42)", () => {
  it("in what the partner holds: four sums and no other, a branch-wide block only of what would be ready", () => {
    const seen = values("getBranchFinances");
    expect(seen.length).toBeGreaterThan(2);
    for (const { where, value } of seen) {
      const parts = ["ready_xof", "on_its_way_xof", "waiting_xof", "blocked_xof"].map((key) => value[key] as number);
      expect(value.at_partner_xof, where).toBe(parts.reduce((sum, part) => sum + part, 0));
      if ((value.blocked_for_all as unknown[]).length > 0) expect(value.ready_xof, where).toBe(0);
      // What the shop owes stands apart, each with its reference, and none of it is back yet (FQ128).
      const debts = value.debts as JsonObject[];
      expect(value.to_return_xof, where).toBe(debts.reduce((sum, one) => sum + (one.left_xof as number), 0));
      expect(
        debts.filter((one) => "returned_at" in one),
        where,
      ).toEqual([]);
    }
  });

  it("in the page of each sum: the sales blocked, the payouts paid", () => {
    const [finances] = values("getBranchFinances");
    const items = (id: string, name: string) =>
      values(id).find(({ where }) => where === `${id}/${name}`)?.value.items as JsonObject[];
    expect(xof(items("listBranchBlockedSales", "two"))).toBe(finances?.value.blocked_xof);
    expect(xof(items("listBranchPayouts", "paid"))).toBe(finances?.value.paid_out_xof);
    expect(items("listBranchPayouts", "paid").every((item) => item.state === "paid")).toBe(true);
    // What's being prepared hasn't left, so it's still in what's ready.
    const preparing = items("listBranchPayouts", "all").filter((item) => item.state === "preparing");
    expect(xof(preparing)).toBeLessThanOrEqual(finances?.value.ready_xof as number);
  });

  it("in a payout: its sales less its fees, as many as it says, each handed over 48 hours before (FQ125)", () => {
    const pages = objects(SHOP, "lines", "fees_xof");
    expect(pages.length).toBeGreaterThan(0);
    for (const { where, value } of pages) {
      const lines = value.lines as JsonObject[];
      expect(value.amount_xof, where).toBe(xof(lines) - (value.fees_xof as number));
      expect(value.sales, where).toBe(lines.length);
      for (const line of lines)
        expect(at(value.prepared_at) - at(line.collected_at), where).toBeGreaterThanOrEqual(48 * HOUR);
    }
  });

  it("in a case: what it holds is the sale's share, and what's lost is held, unpaid or owed, never two of them", () => {
    const cases = objects(SHOP, "kind", "sale");
    expect(cases.length).toBeGreaterThan(10);
    for (const { where, value } of cases) {
      const sale = value.sale as JsonObject;
      const decision = value.decision as JsonObject | undefined;
      const three = [value.held_xof, decision?.not_paid_xof, (value.debt as JsonObject | undefined)?.owed_xof].filter(
        (sum) => sum !== undefined,
      );
      expect(three.length, where).toBeLessThanOrEqual(1);
      // What was given back before the handover left the sale: it has no share any more.
      const back = value.kind === "not_collected" && decision?.outcome === "given_back";
      expect("share_xof" in sale, where).toBe(!back);
      for (const sum of three) if (!back) expect(sum, where).toBe(sale.share_xof);
      if (value.debt !== undefined) expect((value.debt as JsonObject).sale_reference, where).toBe(sale.reference);
      const [price, counter] = [sale.final_price_xof, sale.at_counter_xof ?? 0] as [number, number];
      if ("collected_at" in sale) expect(price, where).toBe((sale.share_xof as number) + counter);
      else expect("at_counter_xof" in sale, where).toBe(false);
    }
  });
});

describe("a shop's states agree with themselves (T34, T42)", () => {
  it("in a payout: paid only with the partner's time, sent once it isn't being prepared", () => {
    const payouts = objects(SHOP, "prepared_at");
    expect(new Set(payouts.map(({ value }) => value.state))).toEqual(
      new Set(["preparing", "paid", "to_verify", "refused"]),
    );
    for (const { where, value, now } of payouts) {
      expect("paid_at" in value, where).toBe(value.state === "paid");
      expect("sent_at" in value, where).toBe(value.state !== "preparing");
      const times = [value.prepared_at, value.sent_at, value.paid_at, now].filter((each) => each !== undefined);
      expect(times.map(at), where).toEqual([...times.map(at)].sort((a, b) => a - b));
    }
  });

  it("in the payout account: verified with its time, and 72 hours of waiting after a change (FQ129)", () => {
    const accounts = objects(SHOP, "changed_at", "number_suffix");
    expect(accounts.length).toBeGreaterThan(4);
    for (const { where, value, now } of accounts) {
      expect("verified_at" in value, where).toBe(value.state === "verified");
      const until = at(value.changed_at) + 72 * HOUR;
      expect("payouts_wait_until" in value ? at(value.payouts_wait_until) : undefined, where).toBe(
        at(now) < until ? until : undefined,
      );
    }
    // An account checked and out of its 72 hours blocks nothing; the others block every sale.
    const all = values("getBranchFinances").find(({ where }) => where.endsWith("all_blocked"));
    expect(all?.value.blocked_for_all).toEqual(["account_not_verified"]);
  });

  it("in a case: decided once resolved, contested once, open to the shop until then, blocking nothing after", () => {
    const pages = objects(SHOP, "can_add", "can_appeal");
    expect(pages.length).toBeGreaterThan(13);
    for (const { where, value, now } of pages) {
      const decided = value.state === "resolved" || value.state === "appealed";
      const decision = value.decision as JsonObject | undefined;
      const appeal = value.appeal as JsonObject | undefined;
      const debt = value.debt as JsonObject | undefined;
      const owes = debt !== undefined && !("returned_at" in debt);
      expect([decision !== undefined, value.can_add], where).toEqual([
        decided,
        !decided || owes || value.state === "appealed",
      ]);
      const lost = decision?.outcome === "given_back" || decision?.outcome === "loss_to_shop";
      // Decided against the shop: either it isn't paid that share, or it owes it.
      expect(lost, where).toBe((decision !== undefined && "not_paid_xof" in decision) || debt !== undefined);
      if (decided) expect("held_xof" in value, where).toBe(false);
      expect(value.can_appeal, where).toBe(lost && appeal === undefined);
      expect(value.state === "appealed", where).toBe(appeal !== undefined && !("answer" in appeal));
      expect(value.problem !== undefined, where).toBe(value.kind === "dispute");
      expect(value.payout !== undefined, where).toBe(value.kind === "payout");
      expect(value.statement !== undefined, where).toBe(
        ["sale", "payout", "restriction"].includes(value.kind as string),
      );
      const steps = (value.history as JsonObject[]).map((step) => at(step.at));
      expect(steps, where).toEqual([...steps].sort((a, b) => a - b));
      expect(at(value.updated_at), where).toBe(
        Math.max(...steps, at((value.debt as JsonObject | undefined)?.returned_at ?? value.opened_at)),
      );
      expect(at(value.updated_at), where).toBeLessThanOrEqual(at(now));
    }
  });

  it("in a question: two days to answer by the server's clock, late only once they've passed without one (FQ128)", () => {
    const asked = objects([...SHOP, ...CASE_COMMANDS], "answer_by", "late");
    expect(asked.some(({ value }) => value.late === true)).toBe(true);
    for (const { where, value, now } of asked) {
      expect(at(value.answer_by) - at(value.asked_at), where).toBe(48 * HOUR);
      if ("answered_at" in value) expect(value.waits, where).toBe(false);
      expect(value.late, where).toBe(value.waits === true && at(now) >= at(value.answer_by));
    }
    // Home says how many wait, and its list puts them first.
    const [home] = values("getBranchDashboard").filter(({ value }) => "case_questions" in value);
    const list = values("listBranchCases").find(({ where }) => where.endsWith("manager"))?.value.items as JsonObject[];
    const waits = list.map((item) => isObject(item.question) && item.question.waits === true);
    expect(waits).toEqual([true, false]);
    expect(home?.value.case_questions).toBe(waits.filter(Boolean).length);
  });

  it("in its photos: links that work an hour at most (T14)", () => {
    const photos = objects([...SHOP, ...CASE_COMMANDS], "url", "url_expires_at");
    expect(photos.length).toBeGreaterThan(8);
    for (const { where, value, now } of photos) {
      const left = at(value.url_expires_at) - at(now);
      expect(left > 0 && left <= HOUR, where).toBe(true);
    }
  });
});

describe("the same case in Studio (S07; spec §17; FQ71, FQ128)", () => {
  const cases = Object.entries(STUDIO_MONEY_CASES) as [string, JsonObject][];

  it("answers `getStudioSupportCase`'s own schema, with nothing outside it", () => {
    const check = Schema.Compile(studio.StudioSupportCase);
    for (const [name, value] of cases) {
      expect(check.Check(value), name).toBe(true);
      expect(unknownKeys(document, { $ref: "#/components/schemas/StudioSupportCase" }, value), name).toEqual([]);
    }
  });

  it("names no partner's reference: those stay on the payment's page, for finance and administration (T13)", () => {
    for (const op of SUPPORT_OPERATIONS)
      for (const field of fieldsOf(op))
        expect(field, `${op.id} ${field}`).not.toMatch(/provider|partner_reference|msisdn|payer|holder/u);
    for (const [name, value] of cases) expect(JSON.stringify(value), name).not.toMatch(/SIM-/u);
    for (const { where, value } of CASE_COMMANDS.flatMap(values))
      expect(JSON.stringify(value), where).not.toMatch(/SIM-/u);
  });

  it("reads as appealed while either side's appeal waits, so a shop's waits in the same queue (FQ71)", () => {
    for (const [name, value] of cases) {
      const waits = [value.appeal, (value.shop as JsonObject | undefined)?.appeal].some(
        (appeal) => isObject(appeal) && !("answer" in appeal),
      );
      expect(value.state === "appealed", name).toBe(waits);
    }
  });

  it("says what's open now: a question while none waits, a decision while one is to be made (FQ128)", () => {
    const shown = [
      ...cases,
      ...CASE_COMMANDS.flatMap(values)
        .filter(({ value }) => "opened_by" in value)
        .map(({ where, value }) => [where, value] as const),
    ];
    expect(shown.length).toBeGreaterThan(18);
    for (const [name, value] of shown) {
      const money = value.money as JsonObject | undefined;
      const question = (value.shop as JsonObject | undefined)?.question;
      const waits = isObject(question) && question.waits === true;
      if (value.state === "resolved") expect(waits, name).toBe(false);
      const mayAsk = value.state !== "resolved" && !waits;
      expect(value.can_ask_shop, name).toBe(value.shop === undefined ? undefined : mayAsk);
      const reported =
        enumOf("BranchCaseProblem").includes(money?.problem as string) && value.kind === "payment_problem";
      const about = value.kind === "purchase_not_collected" || reported;
      const contested = isObject(value.appeal) && !("answer" in value.appeal);
      const open =
        (contested && money?.decision === "supplied_as_agreed") ||
        value.state === "open" ||
        value.state === "in_review";
      expect(value.can_decide, name).toBe(
        money === undefined ? undefined : about && open && money.decision_waiting === undefined,
      );
      // Whether it holds the sale's money is said for as long as it's to decide, a decision that waits included. Nobody
      // reported a purchase that wasn't collected: its money waits for its handover all the same.
      expect(money !== undefined && "holds_share" in money, name).toBe(reported && open);
    }
  });

  it("says of a sale reported again that it holds nothing, until its shop is asked about it (FQ145)", () => {
    let still = 0;
    for (const [name, value] of cases) {
      const money = value.money as JsonObject | undefined;
      if (money === undefined || !("holds_share" in money)) continue;
      const share = (money.order as JsonObject).share as JsonObject;
      const gone = share.state === "in_payout" || share.state === "paid";
      expect(share.state === "held", name).toBe(money.holds_share === true && !gone);
      if (money.holds_share !== false) continue;
      still += 1;
      expect([money.decision, (value.shop as JsonObject).question], name).toEqual(["supplied_as_agreed", undefined]);
    }
    expect(still).toBe(1);
    const { reported_again, reported_again_asked, as_agreed } = STUDIO_MONEY_CASES;
    expect([reported_again.id, reported_again.money.payment_id]).toEqual([
      reported_again_asked.id,
      as_agreed.money.payment_id,
    ]);
    // Its hours are those of the first decision: the shop is paid on time.
    expect(reported_again.money.order.share).toEqual(as_agreed.money.order.share);
    // Neither the buyer nor the shop reads it as such: a shop's own page says what each case blocks (T9).
    for (const name of ["SupportCase", "SupportCasePayment", "BranchCase", "BranchCaseSummary"])
      expect(Object.keys(schemas[name]?.properties as JsonObject), name).not.toContain("holds_share");
  });

  it("gives the money back only once the shop had its time, and the product is accounted for (spec §17; FQ128)", () => {
    const decided = [...cases, ...values("decideStudioCase").map(({ where, value }) => [where, value] as const)];
    let given = 0;
    for (const [name, value] of decided) {
      const money = value.money as JsonObject | undefined;
      const end = money?.decision ?? money?.decision_waiting;
      if (end !== "given_back" || value.kind !== "payment_problem") continue;
      given += 1;
      const question = (value.shop as JsonObject).question as JsonObject;
      const steps = value.history as JsonObject[];
      const at_ = steps.findLast((step) =>
        ["resolved", "appeal_answered", "decision_recorded"].includes(step.kind as string),
      );
      const reply = Math.min(at(question.answered_at ?? question.answer_by), at(question.answer_by));
      expect(at(at_?.at), name).toBeGreaterThanOrEqual(reply);
      if (isObject(value.resolution)) expect(value.resolution.product, name).toBe("returned");
    }
    expect(given).toBeGreaterThan(5);
  });

  it("keeps a decision that waits for a payout's answer to Studio: no refund, no debt, nothing resolved (T34; ADR-077)", () => {
    const { waiting } = STUDIO_MONEY_CASES;
    expect([waiting.state, waiting.money.decision_waiting]).toEqual(["in_review", "given_back"]);
    for (const field of ["decision", "debt"]) expect(field in waiting.money, field).toBe(false);
    expect([waiting.money.refund_owed_xof, waiting.money.order.share.state]).toEqual([0, "in_payout"]);
    for (const name of ["SupportCasePayment", "BranchCase", "BranchCaseSummary"])
      expect(Object.keys(schemas[name]?.properties as JsonObject), name).not.toContain("decision_waiting");
  });

  it("says the operator's own part in its money to that operator, and nowhere else (FQ150; T9)", () => {
    expect(STUDIO_MONEY_CASES.yours.your_part).toBe("shop");
    const says = Object.keys(schemas).filter(
      (name) => "your_part" in ((schemas[name]?.properties ?? {}) as JsonObject),
    );
    expect(says.sort()).toEqual([
      ...["StudioCampaign", "StudioDifference", "StudioPayout", "StudioRefund", "StudioSupportCase"],
    ]);
  });

  it("shows support that a proof is there, never the file (T13, T56)", () => {
    const [proof] = STUDIO_MONEY_CASES.proof_for_support.proofs;
    expect(Object.keys(proof ?? {}).sort()).toEqual(["added_at", "by", "content_type", "id"]);
    expect(schemas.StudioProof?.required).not.toContain("url");
  });

  it("has an account or a shop, money when a payment is behind it, and a statement when someone wrote", () => {
    for (const [name, value] of cases) {
      // Studio opens some by itself about what a buyer has to collect: it reaches that buyer through them (S04).
      const collecting = value.kind === "purchase_not_collected" || value.kind === "purchase_not_supplied";
      expect(value.account !== undefined, name).toBe(value.opened_by === "buyer" || collecting);
      expect(value.money !== undefined, name).toBe(
        collecting || value.kind === "payment_problem" || value.kind === "money_recovery",
      );
      expect(value.statement !== undefined, name).toBe(value.opened_by !== "studio");
      if (value.account === undefined) expect(value.shop, name).toBeDefined();
      expect("next_news_at" in value && value.state === "resolved", name).toBe(false);
      const steps = value.history as JsonObject[];
      expect(
        steps.map((step) => at(step.at)),
        name,
      ).toEqual(steps.map((step) => at(step.at)).sort((a, b) => a - b));
      expect(at(value.updated_at), name).toBe(at(steps.at(-1)?.at));
    }
  });

  it("says the same as the shop's page: the question, the photo, the decision, the debt, each side's own reference", () => {
    const shop = (name: string) =>
      values("getBranchCase").find(({ where }) => where === `getBranchCase/${name}`)?.value as JsonObject;
    const pages = {
      asked: "question",
      answered: "answered",
      given_back: "given_back",
      shop_appealed: "appealed",
      shop_owes: "owes",
    };
    for (const [name, page] of Object.entries(pages)) {
      const ours = STUDIO_MONEY_CASES[name as keyof typeof pages] as unknown as JsonObject;
      const theirs = shop(page);
      const [side, money] = [ours.shop, ours.money] as [JsonObject, JsonObject];
      const order = money.order as JsonObject;
      const sale = theirs.sale as JsonObject;
      expect([side.reference, side.question, side.appeal]).toEqual([theirs.reference, theirs.question, theirs.appeal]);
      expect((side.evidence as JsonObject[]).map((one) => one.id)).toEqual(
        (theirs.evidence as JsonObject[]).map((one) => one.id),
      );
      expect([order.id, order.reference, order.collected_at, money.problem]).toEqual([
        sale.sale_id,
        sale.reference,
        sale.collected_at,
        theirs.problem,
      ]);
      const resolution = ours.resolution as JsonObject | undefined;
      const decision = theirs.decision as JsonObject | undefined;
      expect([money.decision, resolution?.shop_message]).toEqual([decision?.outcome, decision?.message]);
      expect(resolution?.decision).toBe(decision?.outcome);
      const share = order.share as JsonObject;
      expect(share.state === "held" ? share.amount_xof : undefined).toBe(theirs.held_xof);
      expect((money.debt as JsonObject | undefined)?.owed_xof).toBe((theirs.debt as JsonObject | undefined)?.owed_xof);
    }
  });

  it("holds the buyer's sums together: never more back than was taken, owed until the partner says it left (T34, T39)", () => {
    const money = [...cases, ...objects(CASE_COMMANDS, "money").map(({ where, value }) => [where, value] as const)];
    for (const [name, value] of money) {
      if (!isObject(value.money) || !("payment_id" in value.money)) continue;
      const m = value.money;
      const refunds = m.refunds as JsonObject[];
      const settled = refunds.filter((one) => one.state === "confirmed");
      const open = refunds.filter((one) => one.state !== "confirmed" && one.state !== "cancelled");
      expect([m.confirmed_back_xof, m.refund_owed_xof], name).toEqual([xof(settled), xof(open)]);
      const back = xof(settled) + xof(open) + ((m.taken_back_xof ?? 0) as number);
      expect(back, name).toBeLessThanOrEqual(m.received_xof as number);
      expect("taken_back_xof" in m, name).toBe(m.payment_state === "reversed");
      // One waits for the shop's money exactly while the shop owes some that hasn't come back.
      const debt = m.debt as JsonObject | undefined;
      const owes = debt !== undefined && !("returned_at" in debt);
      expect(
        open.some((one) => one.awaiting_recovery === true),
        name,
      ).toBe(owes);
      if (m.decision === "given_back") expect(m.refund_owed_xof, name).toBeGreaterThan(0);
    }
    // The buyer reads the same sum as due, and that it waits (B30).
    const { waiting } = PAYMENT_CASES;
    expect(waiting.payment.awaiting_recovery).toBe(true);
    expect(STUDIO_MONEY_CASES.shop_owes.money.refund_owed_xof).toBe(waiting.resolution.money.refund_due_xof);
  });

  it("previews each decision's sums, and takes from the shop what it gives back, once", () => {
    const previews = values("previewStudioCaseDecision");
    expect(previews.length).toBe(9);
    for (const { where, value } of previews) {
      const ends = value.ends as JsonObject[];
      expect(new Set(ends.map((end) => end.decision)).size, where).toBe(ends.length);
      for (const end of ends) {
        const taken = (end.shop_loses_xof as number) + (end.shop_owes_xof as number);
        // Unless a loss was written off on that payment, which none of these has (stage-4-contract.md section 3).
        expect(taken, where).toBeLessThanOrEqual(end.refund_xof as number);
        if (end.decision === "supplied_as_agreed") expect([end.refund_xof, taken], where).toEqual([0, 0]);
        else expect([end.shop_loses_xof, end.shop_owes_xof], where).toContain(0);
        if (end.decision === "given_back") expect(end.still_held_by, where).toEqual([]);
        if (end.waits_for_payout === true) expect([end.decision, end.shop_loses_xof], where).toEqual(["given_back", 0]);
      }
      // Giving back is there, or why not yet.
      expect(
        ends.some((end) => end.decision === "given_back"),
        where,
      ).toBe(!("given_back_waits_for" in value));
      expect(at(value.expires_at) - at(value.server_time), where).toBe(10 * 60_000);
    }
  });
});

describe("Mon Bro's own cases about what a plan's buyer collects (S07, M19; FQ135, FQ140)", () => {
  const own = Object.entries(PURCHASE_CASES) as [string, JsonObject][];
  const sides = values("getBranchCase").filter(({ value }) => value.kind === "not_collected");

  it("are Studio's, opened by nobody, with no words for a buyer who reads neither (T7)", () => {
    expect(new Set(own.map(([, { kind }]) => kind))).toEqual(
      new Set(["purchase_not_collected", "purchase_not_supplied"]),
    );
    for (const [name, value] of own) {
      expect(value.opened_by, name).toBe("studio");
      expect("statement" in value, name).toBe(false);
      if (isObject(value.resolution)) expect("message" in value.resolution, name).toBe(false);
      for (const step of value.history as JsonObject[])
        if (step.kind === "opened" || step.kind === "resolved") expect("text" in step, name).toBe(false);
    }
  });

  it("say why it couldn't be supplied, in the one the shop has no side of, and decide nothing of it", () => {
    for (const [name, value] of own) {
      const unsupplied = value.kind === "purchase_not_supplied";
      expect("not_supplied" in value, name).toBe(unsupplied);
      expect("shop" in value, name).toBe(!unsupplied);
      if (!unsupplied) continue;
      expect((value.not_supplied as JsonObject).said_at, name).toBe(value.opened_at);
      expect((value.money as JsonObject).order, name).toMatchObject({ state: "cancelled" });
      expect(value.can_decide, name).toBe(false);
    }
    // The shop never reads it again, nor its customer.
    for (const name of ["BranchCase", "BranchCaseSummary", "SupportCase", "Purchase"])
      expect(Object.keys(schemas[name]?.properties as JsonObject), name).not.toContain("not_supplied");
  });

  it("open a purchase nobody collected at the end of its last day, and never give its money to the shop (T43)", () => {
    const reads = own.filter(([, { kind }]) => kind === "purchase_not_collected");
    for (const [name, value] of reads) {
      expect(value.opened_at, name).toBe("2026-12-11T18:00:00Z");
      const { decision } = value.money as JsonObject;
      const { collected_at: collectedAt } = (value.money as JsonObject).order as JsonObject;
      expect(value.state === "resolved", name).toBe(decision !== undefined || collectedAt !== undefined);
      // Handed over, it ends by itself: nobody's resolution.
      expect("resolution" in value, name).toBe(decision !== undefined);
      expect(decision ?? "given_back", name).toBe("given_back");
    }
    for (const { where, value } of values("previewStudioCaseDecision"))
      if (value.case_id === PURCHASE_CASES.not_collected.id)
        for (const end of value.ends as JsonObject[]) expect(end.decision, where).toBe("given_back");
  });

  it("say the same to its shop, that holds nothing for it and reads nothing of its customer's (T9)", () => {
    const ends = {
      not_collected: "answered",
      not_collected_handed_over: "handed_over",
      not_collected_given_back: "given_back",
    };
    expect(sides.map(({ where }) => where)).toEqual(Object.keys(ends).map((name) => `getBranchCase/${name}`));
    for (const { where, value } of sides) {
      const name = `not_collected_${ends[where.replace("getBranchCase/", "") as keyof typeof ends]}`;
      const its = PURCHASE_CASES[name as keyof typeof PURCHASE_CASES] as unknown as JsonObject;
      const [side, money] = [its.shop, its.money] as [JsonObject, JsonObject];
      const [order, sale] = [money.order, value.sale] as [JsonObject, JsonObject];
      expect("held_xof" in value, where).toBe(false);
      expect([value.reference, sale.sale_id, sale.reference, sale.collected_at]).toEqual([
        ...[side.reference, order.id, order.reference, order.collected_at],
      ]);
      const decision = value.decision as JsonObject | undefined;
      expect(decision?.outcome, where).toBe(value.state === "resolved" ? (money.decision ?? "closed") : undefined);
      if (isObject(its.resolution)) expect(decision?.message, where).toBe(its.resolution.shop_message);
    }
  });
});

describe("what the commands take", () => {
  const takes = (schema: TSchema, body: unknown) => Schema.Compile(schema).Check(body);

  it("a payout account by its network, whose it is and its number, with the code just sent: nobody types a name (FQ129)", () => {
    const change = {
      challenge_id: "chg_payout_1",
      code: "000000",
      installation_id: "6f1c2b9e-8a4d-4c3e-9b7a-2d5e8f0a1b3c",
      network_id: "net_b",
      holder: "shop",
      phone: "+22600000017",
    };
    expect(takes(PayoutAccountChange, change)).toBe(true);
    for (const field of Object.keys(change) as (keyof typeof change)[]) {
      const rest = without(change, field);
      expect(takes(PayoutAccountChange, rest), field).toBe(false);
    }
    expect(takes(PayoutAccountChange, { ...change, phone: "00000017" })).toBe(false);
    expect(takes(PayoutAccountChange, { ...change, holder: "Awa" })).toBe(false);
    expect(takes(PayoutAccountChange, { ...change, holder_name: "Awa" })).toBe(false);
    expect(enumOf("PayoutHolder")).toEqual(["owner", "shop"]);
    // What it answers never says the number back.
    for (const { where, value } of values("changePayoutAccount"))
      expect(JSON.stringify(value), where).not.toMatch(/\+226/u);
  });

  it("a shop's case about one thing of its own, and never a payment or a customer", () => {
    const statement = "Le versement n’est pas arrivé.";
    expect(takes(BranchCaseCreate, { about: { type: "payout", payout_id: "pyo_a_1209" }, statement })).toBe(true);
    expect(takes(BranchCaseCreate, { about: { type: "sale", sale_id: "ord_ben_ventilateur" }, statement })).toBe(true);
    expect(takes(BranchCaseCreate, { about: { type: "restriction" }, statement })).toBe(true);
    for (const about of [
      { type: "payment", payment_id: "pay_ben" },
      { type: "sale" },
      { type: "sale", sale_id: "ord_1", payout_id: "pyo_1" },
      { type: "restriction", sale_id: "ord_1" },
    ])
      expect(takes(BranchCaseCreate, { about, statement }), JSON.stringify(about)).toBe(false);
    expect(takes(BranchCaseCreate, { about: { type: "restriction" } })).toBe(false);
  });

  it("an answer of words, photos or both, five photos at most, and an appeal with its why", () => {
    const photos = (n: number) => Array.from({ length: n }, (_, i) => `upl_${String(i)}`);
    expect(takes(BranchCaseMessageCreate, { text: "Oui." })).toBe(true);
    expect(takes(BranchCaseMessageCreate, { photo_upload_ids: photos(5) })).toBe(true);
    expect(takes(BranchCaseMessageCreate, {})).toBe(false);
    expect(takes(BranchCaseMessageCreate, { photo_upload_ids: photos(6) })).toBe(false);
    expect(takes(BranchCaseMessageCreate, { text: "Oui.", release: true })).toBe(false);
    expect(takes(BranchCaseAppeal, { statement: "La grille était entière." })).toBe(true);
    expect(takes(BranchCaseAppeal, {})).toBe(false);
  });

  it("a decision as previewed, one of two, with what each side reads and why, and what became of the product: no sum typed (T43)", () => {
    const decision = {
      preview_id: "prv_case_ben",
      decision: "given_back",
      message: "Tu es remboursé.",
      shop_message: "L’article était cassé.",
      reason: "Photo lue.",
    };
    expect(takes(studio.StudioCaseDecision, decision)).toBe(true);
    expect(takes(studio.StudioCaseDecision, { ...decision, product: "returned" })).toBe(true);
    expect(takes(studio.StudioCaseDecision, { ...decision, product: "lost" })).toBe(false);
    expect(takes(studio.StudioCaseDecision, { ...decision, decision: "half" })).toBe(false);
    expect(takes(studio.StudioCaseDecision, { ...decision, refund_xof: 5_000 })).toBe(false);
    for (const field of Object.keys(decision) as (keyof typeof decision)[]) {
      const rest = without(decision, field);
      // Without words to a buyer who reads no case: which one is the server's to say.
      expect(takes(studio.StudioCaseDecision, rest), field).toBe(field === "message");
    }
  });

  it("a case closed with words for its buyer, or without for one nobody outside Studio reads (FQ140)", () => {
    const closing = { action: "resolve", outcome: "closed", message: "C’est réglé.", reason: "Vu avec la boutique." };
    expect(takes(studio.StudioCaseResolve, closing)).toBe(true);
    expect(takes(studio.StudioCaseResolve, without(closing, "message"))).toBe(true);
    for (const field of ["action", "outcome", "reason"] as const)
      expect(takes(studio.StudioCaseResolve, without(closing, field)), field).toBe(false);
  });

  it("a proof that's a photo or a PDF of 10 MB at most, and a date for news alone", () => {
    const proof = { content_type: "application/pdf", byte_size: 120_000 };
    expect(takes(studio.StudioProofUploadCreate, proof)).toBe(true);
    expect(takes(studio.StudioProofUploadCreate, { ...proof, content_type: "text/html" })).toBe(false);
    expect(takes(studio.StudioProofUploadCreate, { ...proof, byte_size: 10_000_001 })).toBe(false);
    expect(takes(studio.StudioCaseNews, { next_news_at: "2026-12-09T16:00:00Z" })).toBe(true);
    expect(takes(studio.StudioCaseNews, { next_news_at: "2026-12-09T16:00:00Z", refund_at: "x" })).toBe(false);
  });

  it("opens the case operations Studio already used to finance, for cases about money, but for resolving one, an administrator's (FQ71)", () => {
    const live = [
      "listStudioSupportCases",
      "getStudioSupportCase",
      "updateStudioSupportCase",
      "resolveStudioSupportCase",
    ];
    for (const id of live) {
      const op = SUPPORT_OPERATIONS.find((candidate) => candidate.id === id);
      expect(op?.studioRoles, id).toEqual(
        id === "resolveStudioSupportCase" ? ["admin"] : ["support", "finance", "admin"],
      );
    }
    expect(Schema.Compile(BranchCaseSummary).Check(STUDIO_MONEY_CASES.asked)).toBe(false);
  });
});
