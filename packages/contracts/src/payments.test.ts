// Stage 4's money in the contract, part 1 (docs/plans/stage-4-contract.md): who reads what, which
// states and words go together, and that every example adds up. The rules every operation follows are
// in contract.test.ts. Sources: spec §11 to §17, §19, §27, §30; T7, T9, T13, T32 to T44, T56.
import type { TSchema } from "typebox";
import Schema from "typebox/schema";
import { describe, expect, it } from "vitest";

import { errorsOf, type JsonObject } from "./document.ts";
import { document, enumOf, fieldsOf, isObject, objects, schemas, values } from "./examples.testing.ts";
import { PAYMENT_CASES } from "./fixtures/payments.ts";
import type { Operation } from "./operation.ts";
import { OPERATIONS } from "./operations/index.ts";
import { PAYMENT_OPERATIONS, PROVIDER_OPERATIONS } from "./operations/payments.ts";
import { STUDIO_PAYMENT_OPERATIONS } from "./operations/studio-payments.ts";
import { StudioPaymentSearch, StudioRefundFollow, StudioRefundRelaunch } from "./schemas/studio-payments.ts";
import { SupportCase, SupportCaseCreate, SupportCaseSummary } from "./schemas/support.ts";
import { unknownKeys } from "./strict.ts";

const MONEY = [...PAYMENT_OPERATIONS, ...PROVIDER_OPERATIONS, ...STUDIO_PAYMENT_OPERATIONS];
const BUYER = PAYMENT_OPERATIONS.map((op) => op.id);
const STUDIO = STUDIO_PAYMENT_OPERATIONS.map((op) => op.id);
const ALL = [...BUYER, ...STUDIO];
const sum = (rows: unknown, state: (value: string) => boolean) =>
  (rows as JsonObject[])
    .filter((row) => state(row.state as string))
    .reduce((total, row) => total + (row.amount_xof as number), 0);
const open = (state: string) => state !== "confirmed" && state !== "cancelled";

describe("the payments' operations (spec §30)", () => {
  it("are thirteen, a buyer's three, the partner's one and Studio's nine, and no other starts, sends or confirms money", () => {
    expect(BUYER).toEqual(["listMyPayments", "getPaymentAttempt", "checkPaymentAttempt"]);
    expect(PROVIDER_OPERATIONS.map((op) => op.id)).toEqual(["receiveProviderEvent"]);
    expect(STUDIO).toEqual([
      "listStudioPaymentsToCheck",
      "searchStudioPayments",
      "getStudioPayment",
      "checkStudioPayment",
      "listStudioRefunds",
      "getStudioRefund",
      "reconcileStudioRefund",
      "followStudioRefund",
      "relaunchStudioRefund",
    ]);
    // One command makes something: another refund, once the partner closed the first (T41).
    expect(MONEY.filter((op) => op.idempotent).map((op) => op.id)).toEqual(["relaunchStudioRefund"]);
  });

  it("take no amount from anyone: every sum is the server's (T32, T43)", () => {
    const fields = (schema: unknown): string[] => {
      if (!isObject(schema)) return [];
      const own = isObject(schema.properties) ? Object.entries(schema.properties) : [];
      return own.flatMap(([key, child]) => [key, ...fields(child)]);
    };
    for (const op of MONEY)
      for (const field of fields(JSON.parse(JSON.stringify(op.body ?? {}))))
        expect(field, `${op.id}.${field}`).not.toMatch(/amount|xof|price|total|sum/u);
  });

  it("open Studio's money to finance and administration alone, and never to support (spec §32; FQ71)", () => {
    for (const op of STUDIO_PAYMENT_OPERATIONS) expect(op.studioRoles, op.id).toEqual(["finance", "admin"]);
  });

  it("let the partner's servers in by their signature alone, and answer nothing (T34, T56)", () => {
    const [event] = PROVIDER_OPERATIONS;
    expect(event?.public).toBe(true);
    expect(event?.ok).toEqual({ status: 204 });
    expect(event?.body).toBeUndefined();
    expect(event === undefined ? [] : errorsOf(event)).toEqual([
      "INVALID_REQUEST",
      "NOT_FOUND",
      "RATE_LIMITED",
      "UNAUTHENTICATED",
    ]);
  });
});

describe("who reads what (T9, T13)", () => {
  it("shows a buyer their payment by our own references: nothing of the partner's, the journal's or Studio's", () => {
    const [list, page, check] = PAYMENT_OPERATIONS;
    if (list === undefined || page === undefined || check === undefined) throw new Error("the buyer's operations");
    const shared = [
      "id",
      "reference",
      "kind",
      "state",
      "simulated",
      "currency",
      "for",
      "network",
      "amount_xof",
      "fees_xof",
      "started_at",
      "confirmed_at",
      "refunded_xof",
      "refund_owed_xof",
      "has_place",
    ];
    const own = (op: Operation, schema: string) =>
      fieldsOf(op)
        .filter((field) => field.startsWith(`${schema}.`))
        .map((field) => field.slice(schema.length + 1));
    expect(own(list, "PaymentSummary")).toEqual([...shared, "refund_state"].sort());
    const pageFields = [
      ...shared,
      "received_xof",
      "final_price_xof",
      "pickup_balance_xof",
      "refunds",
      "problems",
      "case_id",
      "campaign_id",
      "purchase_id",
      "pay_url",
      "can_check",
      "server_time",
    ].sort();
    expect(own(page, "Payment")).toEqual(pageFields);
    expect(own(check, "Payment")).toEqual(pageFields);
    expect(own(page, "Refund")).toEqual(
      [
        "id",
        "reference",
        "amount_xof",
        "reason",
        "state",
        "late",
        "awaiting_recovery",
        "owed_since",
        "sent_at",
        "confirmed_at",
      ].sort(),
    );
    expect(own(page, "PaymentProduct")).toEqual(["branch", "catalog_version", "condition", "quantity", "variant"]);
    for (const op of PAYMENT_OPERATIONS)
      for (const field of fieldsOf(op))
        expect(field, `${op.id} ${field}`).not.toMatch(
          /^Studio|provider|partner|account|journal|history|assignee|follower|share|phone/u,
        );
  });

  it("gives the partner's page to the payment's buyer alone, in the payment's own read (T13, T34)", () => {
    expect(OPERATIONS.filter((op) => fieldsOf(op).includes("Payment.pay_url")).map((op) => op.id)).toEqual([
      "getPaymentAttempt",
      "checkPaymentAttempt",
    ]);
    expect(
      OPERATIONS.flatMap(fieldsOf).filter((field) => /pay_url$/u.test(field) && !field.startsWith("Payment.")),
    ).toEqual([]);
  });

  it("gives the partner's references to Studio's finance alone, and no raw message, number or name to anyone (T13, T56)", () => {
    const reaching = OPERATIONS.filter((op) => fieldsOf(op).some((field) => field.endsWith(".provider_reference")));
    expect(reaching.map((op) => op.id).sort()).toEqual(
      [
        "checkStudioPayment",
        "followStudioRefund",
        "getStudioPayment",
        "getStudioPayout",
        "getStudioRefund",
        "reconcileStudioPayout",
        "reconcileStudioRefund",
        "relaunchStudioRefund",
      ].sort(),
    );
    for (const op of MONEY)
      for (const field of fieldsOf(op))
        expect(field, `${op.id} ${field}`).not.toMatch(
          /raw|payload|signature|phone|msisdn|payer|holder|account_number/u,
        );
  });

  it("says of every record of money whether it's the simulated partner's (T44)", () => {
    for (const name of [
      "PaymentSummary",
      "Payment",
      "StudioPayment",
      "StudioPaymentToCheck",
      "StudioPaymentFound",
      "StudioRefund",
      "StudioRefundSummary",
      "SupportCasePayment",
    ])
      expect(schemas[name]?.required, name).toContain("simulated");
    for (const { where, value } of objects(ALL, "simulated")) expect(value.simulated, where).toBe(true);
  });

  it("keeps a payment's and a refund's states to these, which the app and Studio each give words to", () => {
    expect(enumOf("PaymentState")).toEqual(["pending", "to_verify", "confirmed", "failed", "reversed"]);
    expect(enumOf("RefundState")).toEqual(["due", "in_progress", "confirmed", "to_verify", "cancelled"]);
  });
});

describe("the examples add up (T32, T36, T38, T39)", () => {
  it("in what went back and what's still owed: each is its own refunds' sum, and never more than was taken", () => {
    const pages = objects([...BUYER, ...STUDIO], "refunds", "refund_owed_xof");
    expect(pages.length).toBeGreaterThan(15);
    for (const { where, value } of pages) {
      const back = (value.refunded_xof ?? value.confirmed_back_xof) as number;
      expect(back, where).toBe(sum(value.refunds, (state) => state === "confirmed"));
      expect(value.refund_owed_xof, where).toBe(sum(value.refunds, open));
      expect(back + (value.refund_owed_xof as number), where).toBeLessThanOrEqual((value.received_xof ?? 0) as number);
    }
  });

  it("in a final price: never above what was accepted, the rest at pickup less the deposit, the difference back", () => {
    let seen = 0;
    for (const { where, value } of objects(BUYER, "refunds", "final_price_xof")) {
      const price = value.final_price_xof as number;
      const paid = value.amount_xof as number;
      if (value.kind === "full") expect(price, where).toBeLessThanOrEqual(paid);
      if (value.pickup_balance_xof !== undefined)
        expect(value.pickup_balance_xof, where).toBe(value.kind === "full" ? 0 : price - paid);
      const difference = (value.refunds as JsonObject[]).find((refund) => refund.reason === "price_difference");
      if (difference !== undefined) expect(difference.amount_xof, where).toBe(paid - price);
      seen += 1;
    }
    expect(seen).toBeGreaterThan(4);
    for (const { where, value } of objects(STUDIO, "maximum_price_xof", "share")) {
      const share = value.share as JsonObject;
      if (value.final_price_xof !== undefined)
        expect(value.final_price_xof, where).toBeLessThanOrEqual(value.maximum_price_xof as number);
      if (share.state === "undecided" || share.state === "none") expect(share.amount_xof, where).toBe(0);
      expect((share.reasons as unknown[]).length > 0, where).toBe(share.state === "held");
    }
  });

  it("in a refund as Studio reads it: what's still refundable is what was taken less the fees, what went back, what's owed and what was taken back", () => {
    const refunds = objects(STUDIO, "still_refundable_xof");
    expect(refunds.length).toBeGreaterThan(8);
    for (const { where, value } of refunds) {
      const [received, still, ...less] = [
        "received_xof",
        "still_refundable_xof",
        "fees_xof",
        "confirmed_back_xof",
        "refund_owed_xof",
        "taken_back_xof",
      ].map((field) => value[field] as number);
      expect(still, where).toBe(less.reduce((left, each) => left - each, received ?? 0));
      expect(still, where).toBeGreaterThanOrEqual(0);
      const mine = value[open(value.state as string) ? "refund_owed_xof" : "confirmed_back_xof"] as number;
      expect(mine, where).toBeGreaterThanOrEqual(value.amount_xof as number);
    }
    // One of them shares its payment with another already back, so the two are counted.
    const both = refunds.filter(({ value }) => value.refund_owed_xof !== 0 && value.confirmed_back_xof !== 0);
    expect(both.map(({ value }) => value.still_refundable_xof)).toEqual([0]);
  });

  it("in a payment another sum was taken for, or one nobody asked for: never confirmed while it's looked into (T34, T56)", () => {
    const doubtful = objects(ALL, "received_xof", "state", "has_place").filter(
      ({ value }) => value.received_xof !== ((value.amount_xof ?? 0) as number) + ((value.fees_xof ?? 0) as number),
    );
    expect(new Set(doubtful.map(({ value }) => value.id))).toEqual(
      new Set(["pay_debby_riz", "pay_debby_ventilateur_acompte", "pay_ben_riz", "pay_unasked"]),
    );
    for (const { where, value } of doubtful)
      expect([value.state, value.has_place, value.refund_owed_xof], where).toEqual(["to_verify", false, 0]);
  });
});

describe("the examples agree with themselves (T34, T35, T41)", () => {
  it("in a payment's state: confirmed with its time, checkable only while the outcome isn't known, one case at a time", () => {
    for (const { where, value, now } of objects(BUYER, "state", "kind", "started_at")) {
      const state = value.state as string;
      expect(value.confirmed_at !== undefined, where).toBe(state === "confirmed" || state === "reversed");
      expect(Date.parse(value.started_at as string), where).toBeLessThanOrEqual(Date.parse(now));
      if (value.has_place === true) expect(state, where).toBe("confirmed");
      if ("refund_state" in value) {
        const back = value.refund_state === "confirmed";
        expect(value.refund_owed_xof === 0, where).toBe(back);
      } else if (!("refunds" in value)) expect(value.refund_owed_xof, where).toBe(0);
      if (!("can_check" in value)) continue;
      // Another sum than asked is Mon Bro's to settle: the partner has nothing more to say of it (F13).
      const asked = (value.amount_xof as number) + (value.fees_xof as number);
      const oursToSettle = "received_xof" in value && value.received_xof !== asked;
      expect(value.can_check, where).toBe((state === "pending" || state === "to_verify") && !oursToSettle);
      expect((value.problems as unknown[]).length === 0, where).toBe(value.case_id !== undefined);
      if (value.has_place !== true) expect("pickup_balance_xof" in value, where).toBe(false);
      // A refund that waits for the shop's money leads to the case that decided it.
      const waits = (value.refunds as JsonObject[]).some((refund) => refund.awaiting_recovery === true);
      if (waits) expect(value.case_id, where).toBe(PAYMENT_CASES.waiting.id);
      // A problem about a refund only where one is owed; about the shop only for a payment with its place.
      const problems = value.problems as string[];
      if (problems.includes("refund_missing")) expect(value.refund_owed_xof, where).toBeGreaterThan(0);
      if (problems.includes("not_supplied")) expect(value.has_place, where).toBe(true);
    }
  });

  it("in the partner's page: only while the payment waits and its place is held, never once the buyer left or a sum was taken (T35)", () => {
    const plans = values("getPaymentAttempt").filter(({ value }) => value.campaign_id !== undefined);
    const by = new Map(plans.map(({ where, value }) => [where, ["pay_url" in value, value.state, value.can_check]]));
    expect(by).toEqual(
      new Map([
        ["getPaymentAttempt/to_pay", [true, "pending", true]],
        ["getPaymentAttempt/left_the_plan", [false, "pending", true]],
        ["getPaymentAttempt/plan_other_sum", [false, "to_verify", false]],
      ]),
    );
    for (const { where, value } of objects(ALL, "pay_url")) expect(value.state, where).toBe("pending");
  });

  it("in a payment as Studio reads it: the same times and the same check as its buyer's, all of a debit without a place owed back", () => {
    const pages = objects(STUDIO, "history", "has_place", "state");
    expect(pages.length).toBeGreaterThan(8);
    for (const { where, value } of pages) {
      const state = value.state as string;
      expect(value.confirmed_at !== undefined, where).toBe(state === "confirmed" || state === "reversed");
      expect(
        [value.reversed_at, value.taken_back_xof].map((each) => each !== undefined),
        where,
      ).toEqual(Array(2).fill(state === "reversed"));
      // Only someone here can settle another amount than asked, a debit nobody asked for, or one taken for another shop.
      const trouble = (value.check as JsonObject | undefined)?.trouble as string;
      const another = value.for_another_shop === true;
      const ours = ["wrong_amount", "not_asked"].includes(trouble) || (trouble === "mismatch" && another);
      if (another) expect(value.received_xof, where).toBeGreaterThan(0);
      expect(value.can_check, where).toBe(state === "pending" || (state === "to_verify" && !ours));
      expect(value.check !== undefined, where).toBe(state === "to_verify" || state === "reversed");
      if (value.has_place === true) expect(state, where).toBe("confirmed");
      else if (state === "confirmed")
        expect((value.refund_owed_xof as number) + (value.confirmed_back_xof as number), where).toBe(
          value.received_xof,
        );
    }
  });

  it("in a refund's state: sent once it isn't due, confirmed with its time, waiting for the shop's money only while due", () => {
    const refunds = objects(ALL, "reason", "awaiting_recovery", "state");
    expect(refunds.length).toBeGreaterThan(25);
    for (const { where, value, now } of refunds) {
      const state = value.state as string;
      if (value.awaiting_recovery === true) expect(state, where).toBe("due");
      if ("sent_at" in value) expect(state, where).not.toBe("due");
      if ("confirmed_at" in value) expect(state, where).toBe("confirmed");
      const DAY = 86_400_000;
      const waited = Date.parse(now) - Date.parse(value.owed_since as string);
      expect(value.late, where).toBe(open(state) && value.awaiting_recovery === false && waited > DAY);
      if (value.late === true) expect(state, where).toBe("to_verify");
      if (!("payment_id" in value)) continue;
      // In Studio, what's to be checked says why. One that ended is only when the partner says otherwise.
      if (open(state)) expect("trouble" in value, where).toBe(state === "to_verify");
      else expect(["mismatch", undefined], where).toContain(value.trouble);
      // One next step at most: another is made, or this one is asked about.
      if (!("can_check" in value)) continue;
      expect(value.can_check, where).toBe(
        value.trouble !== "refused" && "trouble" in value ? true : state === "in_progress",
      );
    }
  });

  it("never offer another refund while the first one's outcome isn't known (T41; UX10, F16)", () => {
    let offered = 0;
    for (const { where, value } of objects(STUDIO, "can_resend")) {
      if (value.can_resend !== true) continue;
      offered += 1;
      expect((value.partner as JsonObject).status, where).toBe("failed");
      expect([value.state, value.confirmed_back_xof, value.can_check], where).toEqual(["to_verify", 0, false]);
    }
    expect(offered).toBeGreaterThan(0);
    const [relaunched] = values("relaunchStudioRefund");
    const refused = values("getStudioRefund").find(({ value }) => value.id === relaunched?.value.replaces);
    expect([relaunched?.value.state, refused?.value.can_resend]).toEqual(["due", true]);
    // The same sum, owed since the same moment: a refusal never starts FQ126's 24 hours again.
    for (const field of ["amount_xof", "reason", "payment_id", "owed_since", "refund_owed_xof"])
      expect(relaunched?.value[field], field).toEqual(refused?.value[field]);
  });

  it("in Studio's list of payments to check: someone here first, then the oldest, each with the trouble its page shows", () => {
    const pages = new Map(values("getStudioPayment").map(({ value }) => [value.id, value]));
    const [some] = values("listStudioPaymentsToCheck");
    const items = some?.value.items as JsonObject[];
    const rank = (item: JsonObject) => `${item.waits_for === "operator" ? "0" : "1"} ${item.since as string}`;
    expect(items.map(rank)).toEqual(items.map(rank).sort());
    for (const item of items) {
      const page = pages.get(item.id);
      expect(page?.check, item.reference as string).toEqual({
        trouble: item.trouble,
        since: item.since,
        waits_for: item.waits_for,
      });
      expect([page?.state, page?.received_xof]).toEqual([item.state, item.received_xof]);
    }
  });

  it("in À traiter's counts for finance: what each page's list holds for someone here (S01)", () => {
    const finance = values("getStudioOverview").filter(({ value }) => value.finance !== undefined);
    const [checks] = values("listStudioPaymentsToCheck");
    const [refunds] = values("listStudioRefunds");
    const [payouts] = values("listStudioPayouts");
    const [differences] = values("listStudioDifferences");
    const toCover = values("listStudioStatements").find(({ value }) => "to_cover_xof" in value)?.value.to_cover_xof;
    const waiting = (checks?.value.items as JsonObject[]).filter((item) => item.waits_for === "operator");
    expect(finance.map(({ value }) => [value.viewer_roles, value.finance])).toEqual([
      [
        ["finance"],
        {
          payments_to_check: waiting.length,
          refunds_to_check: (refunds?.value.items as unknown[]).length,
          payouts_to_send: (payouts?.value.items as unknown[]).length,
          payouts_to_check: 0,
          differences_to_examine: (differences?.value.items as unknown[]).length,
          to_cover_xof: toCover,
          simulated: true,
        },
      ],
    ]);
  });

  it("in a history: the oldest first, nothing after the answer's own time", () => {
    for (const { where, value, now } of objects(STUDIO, "history")) {
      const times = (value.history as JsonObject[]).map((step) => Date.parse(step.at as string));
      expect(times, where).toEqual([...times].sort((a, b) => a - b));
      expect(Math.max(...times), where).toBeLessThanOrEqual(Date.parse(now));
    }
  });
});

describe("a buyer's case about a payment (B30; spec §17)", () => {
  it("names the payment by our reference, the problem and what was decided, and says what waits for the shop's money", () => {
    // Its buyer finds the decided one from the payment too, while the refund waits.
    const waits = values("getPaymentAttempt").find(({ value }) => value.case_id === PAYMENT_CASES.waiting.id);
    expect(waits?.value.id).toBe(PAYMENT_CASES.waiting.payment.payment_id);
    const cases = [PAYMENT_CASES.opened, PAYMENT_CASES.open, PAYMENT_CASES.waiting];
    for (const value of cases) {
      expect(Schema.Compile(SupportCase).Check(value), value.reference).toBe(true);
      expect(unknownKeys(document, { $ref: "#/components/schemas/SupportCase" }, value)).toEqual([]);
      expect([value.kind, value.on_hold, "subject" in value]).toEqual(["payment_problem", false, false]);
    }
    expect(Schema.Compile(SupportCaseSummary).Check(PAYMENT_CASES.summary)).toBe(true);
    // The page of the payment it's about leads to it, and offers no second case meanwhile.
    const late = values("getPaymentAttempt").find(({ value }) => value.case_id !== undefined);
    expect([late?.value.case_id, late?.value.id]).toEqual([
      PAYMENT_CASES.open.id,
      PAYMENT_CASES.open.payment.payment_id,
    ]);
    // Given back after the shop was paid: the sum is due, and nothing says it's on its way (T34).
    const { payment, resolution } = PAYMENT_CASES.waiting;
    expect([payment.decision, payment.awaiting_recovery, resolution.outcome]).toEqual(["given_back", true, "closed"]);
    expect(resolution.money.refund_due_xof).toBeLessThanOrEqual(resolution.money.paid_online_xof);
  });
});

describe("what the commands take", () => {
  const takes = (schema: TSchema, body: unknown) => Schema.Compile(schema).Check(body);

  it("a search by one reference and no other field: never a phone number's, never empty (T13)", () => {
    expect(takes(StudioPaymentSearch, { reference: "P7QM-4TXD" })).toBe(true);
    expect(takes(StudioPaymentSearch, { reference: "SIM-PAY-000388" })).toBe(true);
    for (const reference of ["", "P7Q", " P7QM-4TXD", "a\nb-c"])
      expect(takes(StudioPaymentSearch, { reference }), JSON.stringify(reference)).toBe(false);
    expect(takes(StudioPaymentSearch, { phone: "+22600000002" })).toBe(false);
  });

  it("a follower's next check and a relaunch's reason, and nothing else: no operator named, no amount", () => {
    expect(takes(StudioRefundFollow, { next_check_at: "2026-12-05T16:00:00Z" })).toBe(true);
    expect(takes(StudioRefundFollow, { note: "Rappeler" })).toBe(false);
    expect(takes(StudioRefundFollow, { next_check_at: "2026-12-05T16:00:00Z", assignee: "usr_ben" })).toBe(false);
    expect(takes(StudioRefundRelaunch, { reason: "Refusé par le partenaire." })).toBe(true);
    expect(takes(StudioRefundRelaunch, {})).toBe(false);
    expect(takes(StudioRefundRelaunch, { reason: "Refusé.", amount_xof: 5_000 })).toBe(false);
  });

  it("a case about a payment by its id and its problem (B30)", () => {
    const body = { kind: "payment_problem", statement: "Je n’ai rien reçu." };
    const payment = { payment_id: "pay_debby_huile", problem: "refund_missing" };
    expect(takes(SupportCaseCreate, { ...body, payment })).toBe(true);
    expect(takes(SupportCaseCreate, { ...body, payment: { ...payment, problem: "too_slow" } })).toBe(false);
    expect(takes(SupportCaseCreate, { ...body, payment: { payment_id: "pay_debby_huile" } })).toBe(false);
    expect(takes(SupportCaseCreate, { ...body, payment: { ...payment, amount_xof: 6_000 } })).toBe(false);
  });
});
