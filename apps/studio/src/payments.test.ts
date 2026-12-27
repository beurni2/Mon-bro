// S09's payments (src/payments.ts): the fields the lists and one payment pick from the contract's own
// examples, nothing else (T9); an answer Studio can't read whole is refused, never half shown; every state,
// reason and step the contract names has its words, so one it adds fails here first; which words may stand
// with which state (T34); and the reference a search sends.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

import { describe, expect, it } from "vitest";

import { contractExample, contractExamples } from "./contract-examples.ts";
import {
  ACTORS,
  closedWithoutTrace,
  endedAs,
  EVENT_KINDS,
  HOLD_REASONS,
  NEXT_SENDINGS,
  ORDER_STATES,
  PARTNER_STATUSES,
  PAYMENT_KINDS,
  PAYMENT_STATES,
  paymentHref,
  paymentIdOf,
  paymentsHref,
  paymentWords,
  pickAsked,
  pickFoundPayments,
  pickPayment,
  pickToCheck,
  referenceOf,
  REFUND_REASONS,
  REFUND_STATES,
  refundWords,
  REPLIES,
  SHARE_STATES,
  stepWords,
  toCheckQuery,
  TROUBLES,
  type Step,
} from "./payments.ts";
import { STRINGS as strings } from "./page-strings.ts";

const example = (operation: string, name: string) => structuredClone(contractExample(operation, name));
/** The answer with one field changed, by its path; undefined takes it out. */
function changed(value: Record<string, unknown>, path: string, to: unknown): unknown {
  const keys = path.split(".");
  const last = keys.pop() ?? "";
  let at: Record<string, unknown> = value;
  for (const key of keys) at = at[key] as Record<string, unknown>;
  // eslint-disable-next-line @typescript-eslint/no-dynamic-delete
  if (to === undefined) delete at[last];
  else at[last] = to;
  return value;
}

/** Any value of a shape, for a test that reads the rest of it. */
const anything = expect.any(String) as string;

interface Schema {
  readonly enum?: readonly string[];
  readonly properties?: Readonly<Record<string, Schema>>;
}
const doc = JSON.parse(
  readFileSync(createRequire(import.meta.url).resolve("@monbro/contracts/openapi.json"), "utf8"),
) as { readonly components: { readonly schemas: Readonly<Record<string, Schema>> } };
const named = (name: string) => {
  const schema = doc.components.schemas[name];
  if (schema === undefined) throw new Error(`the contract has no schema ${name}`);
  return schema;
};

/** What Studio knows before the contract has it, for the server to send it safely the day it does: a refund of a Plan
 * d'offre that Mon Bro cancelled (S06). */
const AHEAD: Readonly<Record<string, readonly string[]>> = { RefundReason: ["plan_cancelled"] };

describe("the contract's closed lists", () => {
  it("are Studio's, value for value, each with its words", () => {
    const words = strings.payments;
    for (const [schema, values, its] of [
      ["PaymentState", PAYMENT_STATES, words.state],
      ["RefundState", REFUND_STATES, words.refund],
      ["RefundReason", REFUND_REASONS, words.refundReason],
      ["PaymentKind", PAYMENT_KINDS, words.kind],
      ["PaymentTrouble", TROUBLES, words.trouble],
      ["PartnerStatus", PARTNER_STATUSES, words.said],
      ["HoldReason", HOLD_REASONS, words.hold],
      ["ShareState", SHARE_STATES, words.share],
      ["PaidOrderState", ORDER_STATES, words.order],
    ] as const) {
      const known = new Set([...(named(schema).enum ?? []), ...(AHEAD[schema] ?? [])]);
      expect([...known].sort(), schema).toEqual([...values].sort());
      expect(Object.keys(its).sort(), schema).toEqual([...values].sort());
    }
    expect([...(named("PartnerReply").enum ?? [])].sort()).toEqual([...REPLIES].sort());
    expect([...(named("NextSending").enum ?? [])].sort()).toEqual([...NEXT_SENDINGS].sort());
    expect([...(named("StudioPaymentToCheck").properties?.["waits_for"]?.enum ?? [])].sort()).toEqual(
      [...ACTORS].sort(),
    );
    // The two steps that quote the partner have words with and without what it said.
    expect([...(named("MoneyEventKind").enum ?? [])].sort()).toEqual([...EVENT_KINDS].sort());
    expect(Object.keys(words.step).sort()).toEqual([...EVENT_KINDS, "heardSaid", "answeredSaid"].sort());
    expect(Object.keys(words.meaning).sort()).toEqual([...TROUBLES].sort());
    expect(Object.keys(words.waitsFor).sort()).toEqual([...ACTORS].sort());
  });

  it("say « confirmé » of a payment and « remboursé » of a refund the partner confirmed, and of no other (T34)", () => {
    const paid = PAYMENT_STATES.filter((state) => /confirm/iu.test(paymentWords(state)));
    expect(paid).toEqual(["confirmed"]);
    const given = REFUND_STATES.flatMap((state) =>
      [true, false].map((awaitingRecovery) => ({ state, awaitingRecovery })),
    ).filter((refund) => /rembours|confirm/iu.test(refundWords(refund)));
    expect(given).toEqual([{ state: "confirmed", awaitingRecovery: false }]);
    // Nor of a purchase whose final price is set: its payment may be anywhere.
    for (const state of ORDER_STATES) expect(strings.payments.order[state]).not.toMatch(/confirm/iu);
  });

  it("never say that what Mon Bro asked for is done", () => {
    for (const kind of ["created", "sent", "asked", "no_answer", "followed"] as const) {
      expect(stepWords({ kind, said: null } as Step)).not.toMatch(/confirm|rembours|versé|débité/iu);
    }
  });
});

describe("how the partner had ended one", () => {
  const ended = (...kinds: readonly Step["kind"][]) => endedAs(kinds.map((kind) => ({ kind })));
  it("is read in its history, whatever the partner said since", () => {
    expect(ended("created", "sent", "answered")).toBeNull();
    expect(ended("created", "sent", "heard", "confirmed", "heard", "asked", "answered")).toBe("confirmed");
    expect(ended("created", "sent", "heard", "failed", "heard")).toBe("failed");
  });
});

describe("what closed one that gave nothing", () => {
  /** The last step, closing it, after what the partner said: null for a message that says no more than that something changed. */
  const closed = (...said: readonly Step["said"][]) => {
    const history = [
      { kind: "sent", said: null },
      ...said.map((word) => ({ kind: "heard", said: word })),
      { kind: "failed", said: null },
    ] as Step[];
    const last = history.at(-1);
    return last !== undefined && closedWithoutTrace(last, history);
  };
  it("is that the partner has no trace of it, or its refusal, whatever its record lacks since (T41)", () => {
    expect(closed("not_received")).toBe(true);
    expect(closed("pending", "not_received")).toBe(true);
    expect(closed(null, "not_received", "unknown", "not_received")).toBe(true);
    expect(closed("failed")).toBe(false);
    // A message said that it refused it: its record's silence since doesn't unsay it.
    expect(closed("failed", "not_received")).toBe(false);
    expect(closed("failed", "unknown", "not_received")).toBe(false);
    expect(closed("not_received", "failed")).toBe(false);
  });
  it("is read of a step that closed one alone, in what came before it", () => {
    const [sent, never, close, later] = [
      { kind: "sent", said: null },
      { kind: "answered", said: "not_received" },
      { kind: "failed", said: null },
      { kind: "heard", said: "failed" },
    ] as [Step, Step, Step, Step];
    expect(closedWithoutTrace(close, [sent, never, close, later])).toBe(true);
    expect(closedWithoutTrace(never, [sent, never, close])).toBe(false);
  });
});

describe("the payments to check", () => {
  it("keep what's wrong, who acts next, the shop and both sums, and nothing else (T9)", () => {
    const page = pickToCheck(example("listStudioPaymentsToCheck", "some"));
    expect(page?.items.map(({ trouble, waitsFor }) => [trouble, waitsFor])).toEqual([
      ["not_asked", "operator"],
      ["taken_back", "operator"],
      ["wrong_amount", "operator"],
      ["no_answer", "partner"],
    ]);
    expect(page?.items[2]).toEqual({
      id: "pay_ben_riz",
      reference: "Z6TB-4QCN",
      simulated: true,
      trouble: "wrong_amount",
      since: "2026-12-05T09:31:00Z",
      waitsFor: "operator",
      askedXof: 3_000,
      receivedXof: 2_500,
      place: { shop: anything, zone: anything },
      partner: { status: "confirmed", at: "2026-12-05T09:31:00Z" },
    });
    expect(page?.next).toBeNull();
    const text = JSON.stringify(page);
    for (const id of ["br_", "zone_", "SIM-"]) expect(text).not.toContain(`"${id}`);
  });

  it("are refused whole when one can't be read", () => {
    const first = (path: string, to: unknown) => {
      const page = example("listStudioPaymentsToCheck", "some");
      changed((page["items"] as Record<string, unknown>[])[2] ?? {}, path, to);
      return pickToCheck(page);
    };
    expect(first("since", "2026-12-05T09:31:00Z")).not.toBeNull();
    for (const [path, to] of [
      ["trouble", "lost"],
      ["waits_for", "nobody"],
      ["since", "hier"],
      ["simulated", undefined],
      ["received_xof", 2_500.5],
      ["asked_xof", -1],
      ["branch", { name: "Alimentation Wend" }],
      ["reference", "+22670000027"],
    ] as const) {
      expect(first(path, to), path).toBeNull();
    }
    expect(pickToCheck(null)).toBeNull();
  });
});

describe("a search", () => {
  it("keeps a line for each payment found", () => {
    const found = pickFoundPayments(example("searchStudioPayments", "account"));
    expect(found?.items.map(({ state, refund, amountXof }) => [state, refund, amountXof])).toEqual([
      ["to_verify", null, 3_000],
      ["confirmed", "in_progress", 15_000],
      ["confirmed", null, 1_000],
      ["confirmed", "to_verify", 6_000],
    ]);
    expect(found?.more).toBe(false);
    expect(pickFoundPayments(example("searchStudioPayments", "none"))?.items).toEqual([]);
    expect(pickFoundPayments(changed(example("searchStudioPayments", "one"), "more", undefined))).toBeNull();
  });

  it("sends one whole reference, its ends trimmed", () => {
    expect(referenceOf("  Q7MX-3KDP ")).toEqual({ reference: "Q7MX-3KDP" });
    // Ours in capitals, as they're written; the partner's as typed, since its own rules aren't ours.
    expect(referenceOf("p7qm-4txd")).toEqual({ reference: "P7QM-4TXD" });
    // Read aloud, or pasted from a message that changed its hyphen: still ours.
    for (const typed of ["P7QM 4TXD", "p7qm  4txd", "P7QM\u00a04TXD", "P7QM – 4TXD", "P7QM—4TXD", "P7QM\u20114TXD"]) {
      expect(referenceOf(typed), typed).toEqual({ reference: "P7QM-4TXD" });
    }
    // It could be either: the API looks for both.
    expect(referenceOf("p7qm4txd")).toEqual({ reference: "p7qm4txd" });
    // No reference of ours holds these: the partner's, exactly as given.
    for (const typed of ["SIM 000388 A", "ABCD 1234", "abc0-defg"])
      expect(referenceOf(typed)).toEqual({ reference: typed });
    expect(referenceOf("sim-pay-000388")).toEqual({ reference: "sim-pay-000388" });
    expect(referenceOf("SIM-PAY-000388")).toEqual({ reference: "SIM-PAY-000388" });
    expect(referenceOf(" \t")).toEqual({ invalid: "empty" });
    expect(referenceOf("Q7M")).toEqual({ invalid: "format" });
    expect(referenceOf("Q".repeat(128))).toEqual({ reference: "Q".repeat(128) });
    expect(referenceOf("Q".repeat(129))).toEqual({ invalid: "format" });
  });
});

describe("one payment", () => {
  it("reads each of the contract's examples", () => {
    for (const [name, value] of Object.entries(contractExamples("getStudioPayment"))) {
      expect(pickPayment(value), name).not.toBeNull();
    }
  });

  it("keeps each sum as the API gives it, and works none out (T38)", () => {
    const payment = pickPayment(example("getStudioPayment", "confirmed"));
    expect(payment).toMatchObject({
      amountXof: 15_000,
      feesXof: 0,
      receivedXof: 15_000,
      givenBackXof: 0,
      owedBackXof: 5_000,
      sale: {
        maximumXof: 15_000,
        finalXof: 10_000,
        share: { amountXof: 10_000, state: "held", reasons: ["refund_open"] },
        planId: null,
      },
    });
    // The Plan d'offre it was made in, when the API names it.
    const planned = pickPayment(
      changed(example("getStudioPayment", "confirmed"), "order.campaign_id", "pl_ventilateur"),
    );
    expect(planned?.sale?.planId).toBe("pl_ventilateur");
    expect(pickPayment(changed(example("getStudioPayment", "confirmed"), "order.campaign_id", "../equipe"))).toBeNull();
    // Sums that don't add up are shown as they came: the page doesn't correct the server.
    const odd = pickPayment(changed(example("getStudioPayment", "confirmed"), "refund_owed_xof", 1));
    expect(odd?.owedBackXof).toBe(1);
  });

  it("keeps the partner's reference and the buyer's account's, never an id, a name or a raw message (T9, T13)", () => {
    const value = example("getStudioPayment", "wrong_amount");
    const planted = { phone: "+22670000027", payer: "Debby", raw: { msisdn: "22670000027" }, buyer_id: "usr_debby" };
    const payment = pickPayment({
      ...value,
      ...planted,
      partner: { ...(value["partner"] as object), ...planted },
      order: { ...(value["order"] as object), ...planted },
    });
    expect(payment).toMatchObject({ partnerReference: "SIM-PAY-000385", accountReference: "B3KD-5RWU" });
    const text = JSON.stringify(payment);
    for (const secret of ["70000027", "Debby", "usr_", "ord_", "br_", "zone_", "var_"]) {
      expect(text, secret).not.toContain(secret);
    }
  });

  it("leads to the buyer's case about it, when there's one", () => {
    const about = { id: "cas_debby_riz", reference: "C7JY-4RTP", resolved: true };
    const read = example("getStudioPayment", "confirmed");
    expect(pickPayment(read)?.case).toBeNull();
    expect(pickPayment({ ...read, case: { ...about, account: "usr_debby" } })?.case).toEqual(about);
  });

  it("leads to the server's own case beside it, for a payment the partner took back", () => {
    const own = { id: "cas_recovery_polo", reference: "E9TB-4LXN", resolved: false };
    expect(pickPayment(example("getStudioPayment", "confirmed"))?.recovery).toBeNull();
    expect(pickPayment(example("getStudioPayment", "taken_back"))).toMatchObject({ case: null, recovery: own });
  });

  it("is refused whole when a field isn't one Studio reads", () => {
    for (const [path, to] of [
      ["state", "paid"],
      ["received_xof", "15 000"],
      ["has_place", undefined],
      ["simulated", undefined],
      ["order.share.state", "released"],
      ["order.share.reasons", ["bored"]],
      ["history", [{ kind: "guessed", at: "2026-12-05T10:00:00Z" }]],
      ["refunds", undefined],
      ["can_check", "yes"],
      ["case", { id: "../x", reference: "C7JY-4RTP", resolved: false }],
      ["case", { id: "cas_x", reference: "C7JY-4RTP" }],
      ["recovery_case", { id: "cas_x", reference: "7YC", resolved: false }],
    ] as const) {
      expect(pickPayment(changed(example("getStudioPayment", "confirmed"), path, to)), path).toBeNull();
    }
  });

  it("reads a blank text as absent, and a history of any length, rather than hide the payment", () => {
    const blank = changed(example("getStudioPayment", "no_answer"), "network", " ") as Record<string, unknown>;
    const steps = blank["history"] as Record<string, unknown>[];
    changed(steps[0] ?? {}, "note", "");
    blank["history"] = Array.from({ length: 1_500 }, (_, at) => steps[at % steps.length]);
    const read = pickPayment(blank);
    expect(read?.network).toBeNull();
    expect(read?.history).toHaveLength(1_500);
    expect(read?.history[0]?.note).toBeNull();
    const found = example("searchStudioPayments", "one");
    changed((found["items"] as Record<string, unknown>[])[0] ?? {}, "product_title", "");
    expect(pickFoundPayments(found)?.items[0]?.product).toBeNull();
  });

  it("dates a refund given back by the partner's word, and any other by its last change", () => {
    const refund = (state: string, partner?: object) => {
      const value = example("getStudioPayment", "confirmed");
      const [line] = value["refunds"] as Record<string, unknown>[];
      return pickPayment({ ...value, refunds: [{ ...line, state, partner }] })?.refunds[0];
    };
    const said = { status: "confirmed", heard_at: "2026-12-05T08:42:00Z", effective_at: "2026-12-05T08:40:00Z" };
    expect(refund("confirmed", said)?.confirmedAt).toBe("2026-12-05T08:40:00Z");
    expect(refund("confirmed", { ...said, effective_at: undefined })?.confirmedAt).toBe("2026-12-05T08:42:00Z");
    expect(refund("confirmed")?.confirmedAt).toBeNull();
    expect(refund("in_progress", said)).toMatchObject({ confirmedAt: null, updatedAt: "2026-12-05T08:30:00Z" });
  });

  it("names who asked: an operator, one with no name, or the server itself", () => {
    const step = (by?: object) => {
      const value = changed(example("getStudioPayment", "no_answer"), "history", [
        { kind: "asked", at: "2026-12-05T10:02:00Z", ...(by === undefined ? {} : { by }) },
      ]);
      return pickPayment(value)?.history[0]?.by;
    };
    expect(step({ display_name: "Ben" })).toBe("Ben");
    expect(step({})).toBe("");
    expect(step()).toBeNull();
  });
});

describe("asking the partner", () => {
  it("keeps the reply and what it said", () => {
    expect(pickAsked(contractExample("checkStudioPayment", "confirmed"))).toEqual({
      reply: "answered",
      said: "confirmed",
      state: "confirmed",
    });
    expect(pickAsked(contractExample("checkStudioPayment", "unreachable"))).toEqual({
      reply: "unreachable",
      said: "pending",
      state: "to_verify",
    });
    // The partner's word doesn't make the payment's state: a debit nobody asked for stays to be checked (T34).
    const notAsked = example("getStudioPayment", "not_asked");
    expect(pickAsked({ reply: "answered", payment: notAsked })).toMatchObject({
      said: "confirmed",
      state: "to_verify",
    });
    expect(pickAsked({ reply: "sent", payment: {} })).toBeNull();
    expect(pickAsked({ reply: "answered" })).toBeNull();
  });
});

describe("addresses", () => {
  it("carry the page of the list, and never a reference (T13)", () => {
    expect(paymentsHref()).toBe("/finances/paiements");
    expect(paymentsHref("page 2")).toBe("/finances/paiements?curseur=page+2");
    expect(paymentHref("pay_debby_riz", "page-2")).toBe("/finances/paiements/pay_debby_riz?curseur=page-2");
    expect(toCheckQuery(null)).toBe("");
    expect(toCheckQuery("page-2")).toBe("?cursor=page-2");
    expect(paymentIdOf("pay_debby_riz")).toBe("pay_debby_riz");
    expect(paymentIdOf("../x")).toBeNull();
  });
});
