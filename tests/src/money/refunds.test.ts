// Refunds, from what owes one to the partner's word (spec §13, §15 to §17; T24, T34, T38, T39, T41, T55, T56; F10, F12, F16;
// UX10; FQ126; ADR-077; docs/plans/stage-4-refunds.md sections 2 to 6): each reason, each way the partner can answer, what a
// person may do about one it refused, and a payment taken back. After each test, our books add up; and unless it speaks
// for the partner, they're the simulated partner's too (./payment-world.ts).
import { randomUUID } from "node:crypto";
import {
  askRefund,
  OUTCOME_NAMES,
  PartnerUnreachable,
  PartnerUnreadable,
  type Movement,
  type OutcomeName,
} from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ask, people, readAs, refusal, someone } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import {
  acts,
  asked,
  DAY,
  HOUR,
  inTurn,
  MINUTE,
  paid,
  SECOND,
  trialOn,
  type PaymentWorld,
  type Seen,
  type SeenRefund,
} from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
/** A test that says itself what the partner did with a refund, so the simulated one's books say nothing of it. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);

const refundsOf = (world: PaymentWorld, payment: Seen) => world.refunds(payment.debit ?? "");
/** The one refund of a payment. */
async function only(world: PaymentWorld, payment: Seen): Promise<SeenRefund> {
  const [refund, ...others] = await refundsOf(world, payment);
  if (refund === undefined || others.length > 0) throw new Error("not one refund");
  return refund;
}
/** A payment of 15 000 whose final price is 10 000, with the 5 000 it owes back, not sent yet. */
async function owing(world: PaymentWorld) {
  const sale = await paid(world);
  expect(await sale.price(10_000)).toBe(true);
  return { ...sale, refund: await only(world, sale.payment), look: () => only(world, sale.payment) };
}
/** The same, sent, the partner silent about it: what it says from there is the test's to `say`. */
async function sent(world: PaymentWorld) {
  const sale = await owing(world);
  world.holdRefunds();
  await world.work();
  expect(await sale.look()).toMatchObject({ state: "submitted", sends: false });
  const merchant = await world.merchantOf(sale.order);
  return { ...sale, say: (over: Partial<Movement> = {}) => world.refundMovement(sale.refund, merchant, over) };
}
const sendsOf = (world: PaymentWorld, { reference }: SeenRefund) =>
  world.askedBack.filter((each) => each === `send ${reference}`).length;
/**
 * The same sale, its partner's record written refund by refund: what `holds` was last given for one, and silence for
 * the others. `of` is the refund made in that place, and `say` a movement for it.
 */
async function recorded(world: PaymentWorld) {
  const sale = await paid(world);
  expect(await sale.price(10_000)).toBe(true);
  const merchant = await world.merchantOf(sale.order);
  const records = new Map<string, readonly Movement[]>();
  const read = (reference: string) => {
    const movements = records.get(reference);
    if (movements === undefined) return Promise.reject(new PartnerUnreachable("a test that says nothing of it"));
    return Promise.resolve({ movements, declined: null, raw: "the record" });
  };
  const silent = { ...world.partner };
  world.partner.requestRefund = async (instruction) => {
    await silent.requestRefund(instruction).catch(() => undefined);
    return read(instruction.reference);
  };
  world.partner.lookupRefund = async (reference) => {
    await silent.lookupRefund(reference).catch(() => undefined);
    return read(reference);
  };
  world.holdRefunds();
  const of = async (at: number): Promise<SeenRefund> => {
    const refund = (await refundsOf(world, sale.payment))[at];
    if (refund === undefined) throw new Error(`no refund ${String(at)}`);
    return refund;
  };
  return {
    ...sale,
    of,
    say: async (at: number, over: Partial<Movement> = {}) => world.refundMovement(await of(at), merchant, over),
    holds: async (at: number, ...movements: Movement[]) => void records.set((await of(at)).reference, movements),
    silent: async (at: number) => void records.delete((await of(at)).reference),
  };
}
const FAILED = { status: "failed", effectiveAt: null } as const;
const PENDING = { status: "pending", effectiveAt: null } as const;
const sendings = (world: PaymentWorld) => world.askedBack.filter((each) => each.startsWith("send")).length;

const OWED = { partner_clearing: 15_000, buyer_refund_payable: 5_000, conditional_merchant_payable: 10_000 };
const GIVEN = { partner_clearing: 10_000, conditional_merchant_payable: 10_000 };

/** « Relancer », as finance presses it on the refund it reads. */
const relaunch = (world: PaymentWorld, who: string, refund: SeenRefund, key = randomUUID()) =>
  ask(
    world,
    who,
    "POST",
    `/v1/studio/refunds/${refund.id}/relaunches`,
    { reason: "Le partenaire dit que ce remboursement a échoué." },
    { "idempotency-key": key, "if-match": `"${String(refund.version)}"` },
  );
/** « Vérifier » on a refund. */
const verify = (world: PaymentWorld, who: string, refund: SeenRefund) =>
  ask(world, who, "POST", `/v1/studio/refunds/${refund.id}/reconcile`, { reason: "L’acheteur dit n’avoir rien reçu." });

describe("what owes a refund (spec §13, §17; T38, T39)", () => {
  it.each([
    ["the difference with the final price", {}, "price", [["price_difference", 5_000]]],
    ["nothing for a deposit under the final price", { paymentModel: "deposit" }, "price", []],
    [
      "all of it, but the fees, when the minimum isn't met",
      { buyerFeesXof: 150 },
      "minimum_not_met",
      [["minimum_not_met", 15_000]],
    ],
    ["all of it when the shop cancels", {}, "seller_cancelled", [["seller_cancelled", 15_000]]],
    [
      "the deposit when the buyer cancels",
      { paymentModel: "deposit" },
      "buyer_cancelled",
      [["buyer_cancelled", 3_000]],
    ],
    [
      "the difference, then the rest, when the shop can't supply",
      {},
      "not_supplied",
      [
        ["price_difference", 5_000],
        ["not_supplied", 10_000],
      ],
    ],
  ] as const)("is %s", (_, over, what, owed) =>
    trial(async (world) => {
      const { payment, ...sale } = await paid(world, over);
      if (what === "price" || what === "not_supplied") await sale.price(10_000);
      if (what !== "price") await sale.end(what);
      const due = await refundsOf(world, payment);
      expect(due.map(({ reason, amount, state, sends }) => [reason, amount, state, sends])).toEqual(
        owed.map((each) => [...each, "due", true]),
      );
      expect(new Set([payment.reference, ...due.map(({ reference }) => reference)]).size).toBe(due.length + 1);
      await world.pass(MINUTE);
      const back = await refundsOf(world, payment);
      expect(back.map(({ state, amount }) => [state, amount])).toEqual(owed.map(([, amount]) => ["confirmed", amount]));
      for (const refund of back) {
        expect(sendsOf(world, refund)).toBe(1);
        expect(await world.refundSteps(refund.id)).toEqual([
          "created",
          "sent",
          "answered pending",
          "heard confirmed",
          "confirmed",
        ]);
      }
    })(),
  );
  it(
    "is the whole of a debit that came too late, and of a second one",
    trial(async (world) => {
      const order = await world.order();
      await world.start(order);
      await world.plays.play("collection", (await world.payment(order)).reference, "debited_twice");
      await world.pass(MINUTE);
      const [first, second] = await world.payments(order);
      if (first === undefined || second === undefined) throw new Error("two payments");
      expect(await refundsOf(world, first)).toEqual([]);
      expect(await only(world, second)).toMatchObject({ reason: "no_place", amount: 15_000 });
      await acts(world, order).price(10_000);
      await world.pass(MINUTE);
      // Each debit gives back its own, never more than it took.
      expect(await only(world, first)).toMatchObject({ reason: "price_difference", amount: 5_000, state: "confirmed" });
      expect(await only(world, second)).toMatchObject({ amount: 15_000, state: "confirmed" });
    }),
  );
});

describe("sent once, under one reference, and asked about until its outcome is known (T41, T55; F16)", () => {
  // How each way the partner can answer ends, two days later, and how often the instruction left.
  const ENDS: Partial<Record<OutcomeName, readonly [state: string, trouble: string | null, sends: number]>> = {
    success: ["confirmed", null, 1],
    refused: ["exception", "refused", 1],
    declined: ["exception", "refused", 1],
    silent_then_success: ["confirmed", null, 1],
    silent_then_refused: ["exception", "refused", 1],
    late_success: ["confirmed", null, 1],
    two_days: ["confirmed", null, 1],
    never_received: ["confirmed", null, 2],
    message_twice: ["confirmed", null, 1],
    messages_out_of_order: ["confirmed", null, 1],
    messages_disagree: ["confirmed", null, 1],
    bare_message: ["confirmed", null, 1],
    no_message: ["confirmed", null, 1],
    wrong_amount: ["exception", "mismatch", 1],
    unmapped_code: ["exception", "unknown_status", 1],
  };
  it("covers every way a refund can go", () => {
    const others = ["debited_twice", "account_closed"];
    expect(Object.keys(ENDS).toSorted()).toEqual(OUTCOME_NAMES.filter((name) => !others.includes(name)).toSorted());
  });
  it.each(Object.entries(ENDS))("%s", (outcome, [state, trouble, sends]) =>
    trial(
      async (world) => {
        const { payment, price, order } = await paid(world);
        await world.plays.play("refund", payment.reference, outcome as OutcomeName);
        await price(10_000);
        await world.pass(2 * DAY + HOUR);
        const refund = await only(world, payment);
        expect(refund).toMatchObject({ state, trouble, amount: 5_000 });
        expect(sendsOf(world, refund)).toBe(sends);
        expect(await world.money(await world.payment(order))).toEqual(state === "confirmed" ? GIVEN : OWED);
        const [held] = await world.sql<[{ n: number }]>`
          SELECT count(*)::int AS n FROM app.simulated_movement WHERE kind = 'refund' AND reference = ${refund.reference}`;
        expect(held.n).toBe(outcome === "declined" ? 0 : 1);
      },
      undefined,
      // Another sum than asked is for the partner's statement (slice 9).
      outcome !== "wrong_amount",
    )(),
  );
  it(
    "is written as sent before the call, and never sent as another while nobody answers",
    scripted(async (world) => {
      const { refund, look, say } = await sent(world);
      expect(await world.refundSteps(refund.id)).toEqual(["created", "sent", "no_answer"]);
      await world.pass(3 * DAY);
      expect(sendsOf(world, refund)).toBe(1);
      expect(world.askedBack.length).toBeGreaterThan(20);
      expect(await look()).toMatchObject({ state: "submitted", trouble: null, reference: refund.reference });
      // One line says it went without an answer, however often it was asked.
      expect(await world.refundSteps(refund.id)).toEqual(["created", "sent", "no_answer"]);
      // Studio says that it waits, though nothing failed on our side (spec §33).
      expect(await world.late()).toEqual(["refunds 1"]);
      world.recordRefund(say());
      await world.pass(6 * HOUR);
      expect(await look()).toMatchObject({ state: "confirmed" });
      expect(await world.late()).toEqual([]);
    }),
  );
  it(
    "goes again, the same one, once the partner has had an hour to know it and says it never did",
    scripted(async (world) => {
      const { refund, look, say } = await sent(world);
      world.recordRefund();
      await world.pass(59 * MINUTE);
      expect(sendsOf(world, refund)).toBe(1);
      expect(await look()).toMatchObject({ state: "submitted", sends: false, said: "not_received" });
      await world.pass(6 * MINUTE);
      expect(sendsOf(world, refund)).toBe(2);
      expect(await look()).toMatchObject({ id: refund.id, reference: refund.reference, state: "submitted" });
      world.recordRefund(say());
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "never goes again once the partner named a movement for it, even if its record then has none",
    scripted(async (world) => {
      const { refund, look, say } = await sent(world);
      await world.tell(say({ status: "pending", effectiveAt: null }));
      world.recordRefund();
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "exception", trouble: "mismatch" });
      expect(sendsOf(world, refund)).toBe(1);
    }),
  );
  it(
    "waits, unsent, while its payment is in doubt, and goes once the record says it was taken (T39)",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const done = say();
      await world.tell(done);
      await world.work();
      // Said to have failed after all, and its record says nothing yet.
      await world.tell({ ...done, status: "failed" });
      await world.work();
      await acts(world, order).price(10_000);
      await world.pass(HOUR);
      const payment = await world.payment(order);
      expect(payment.asks).toBe(true);
      expect(await only(world, payment)).toMatchObject({ state: "due", sends: true });
      expect(world.askedBack).toEqual([]);
      world.record(done);
      world.holdRefunds();
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, asks: false });
      expect(await only(world, payment)).toMatchObject({ state: "submitted" });
      expect(sendsOf(world, await only(world, payment))).toBe(1);
    }),
  );
  it(
    "isn't sent by a server that has another partner, or none (T34)",
    trial(async (world) => {
      const { look } = await owing(world);
      const another = { ...world.partner, environment: "sandbox" as const };
      for (const partner of [undefined, another]) {
        await world.work(partner === undefined ? {} : { partner });
        expect(await look()).toMatchObject({ state: "due", sends: true });
        world.clock.advance(HOUR);
      }
      expect(world.askedBack).toEqual([]);
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed" });
    }),
  );
});

describe("the partner's word (T34, T56; F03, F04)", () => {
  it(
    "is posted once, at the partner's own moment, however often it's said",
    scripted(async (world) => {
      const { payment, refund, look, say, order } = await sent(world);
      const movement = say({ effectiveAt: world.now().epochMicroseconds - 1_000_000n });
      await world.pass(MINUTE);
      await world.tell(movement);
      await world.tell(movement);
      await world.work();
      world.recordRefund(movement);
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null, theirs: movement.providerReference });
      expect(await world.money(await world.payment(order))).toEqual(GIVEN);
      const posted = await world.sql`
        SELECT source_id, amount_xof::int AS amount, happened_at = to_timestamp(${String(movement.effectiveAt)}::numeric / 1000000) AS theirs
        FROM app.journal_entry WHERE debit_id = ${payment.debit} AND kind = 'refund_confirmed'`;
      expect([...posted]).toEqual([{ source_id: refund.id, amount: 5_000, theirs: true }]);
    }),
  );
  it.each([
    ["less than asked", { amount: 4_999 }],
    ["more than asked", { amount: 5_001 }],
    ["another currency", { currency: "EUR" }],
    ["another shop", { merchant: "mrc_another" }],
    ["no shop", { merchant: null }],
  ] as const)("posts nothing for %s, whoever says so, and never sends another", (_, change) =>
    scripted(async (world) => {
      const { order, refund, look, say } = await sent(world);
      await world.tell(say(change));
      await world.work();
      expect(await look()).toMatchObject({ state: "submitted", asks: true });
      world.recordRefund(say(change));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "exception", trouble: "mismatch", asks: false });
      expect(await world.money(await world.payment(order))).toEqual(OWED);
      expect(sendsOf(world, refund)).toBe(1);
    })(),
  );
  it(
    "is asked for when only a message says it failed: money may have moved (F16)",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { look, say } = await sent(world);
      const failed = say({ status: "failed", effectiveAt: null });
      await world.tell(failed);
      await world.work();
      expect(await look()).toMatchObject({ state: "submitted", trouble: null, asks: true, said: "failed" });
      expect(await refusal(relaunch(world, finance, await look()))).toEqual([409, "STATE_CONFLICT"]);
      // Its record says it went.
      world.recordRefund(say());
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null });
    }),
  );
  it(
    "is a refusal once its record says so, and it's still confirmed if the money moved after all",
    scripted(async (world) => {
      const { order, look, say } = await sent(world);
      world.recordRefund(say({ status: "failed", effectiveAt: null }));
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "exception", trouble: "refused", asks: false });
      // An older word that arrives late changes nothing.
      await world.tell(say({ status: "pending", effectiveAt: null }));
      await world.work();
      expect(await look()).toMatchObject({ state: "exception", trouble: "refused", said: "failed", asks: false });
      world.recordRefund(say());
      await world.tell(say());
      await world.work();
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null });
      expect(await world.money(await world.payment(order))).toEqual(GIVEN);
    }),
  );
  it(
    "is asked again while it can't be read, or says what nobody mapped",
    scripted(async (world) => {
      const { look, say } = await sent(world);
      world.script.refund = new PartnerUnreadable("a refund's lookup", "<html>");
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "exception", trouble: "unknown_status", said: "unknown" });
      world.recordRefund(say({ status: "unknown", code: "X-9", effectiveAt: null }));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "exception", trouble: "unknown_status" });
      world.recordRefund(say({ status: "pending", effectiveAt: null }));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "submitted", trouble: null });
      world.recordRefund(say());
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null });
    }),
  );
  it(
    "that says otherwise once it's confirmed changes no money, and someone looks",
    scripted(async (world) => {
      for (const said of [
        { status: "failed", effectiveAt: null },
        { status: "reversed", reversedAt: 1_798_800_000_000_000n },
        // A second movement for the one instruction.
        { providerReference: "SIM-REF-TWICE" },
      ] as const) {
        const { order, refund, look, say } = await sent(world);
        world.recordRefund(say());
        await world.pass(MINUTE);
        expect(await look()).toMatchObject({ state: "confirmed", trouble: null });
        const twice = "providerReference" in said;
        world.recordRefund(...(twice ? [say()] : []), say(said));
        await world.tell(say(said));
        await world.pass(HOUR);
        const now = await look();
        expect(now).toMatchObject({ state: "confirmed", trouble: "mismatch", asks: false });
        expect(now.theirs).toBe(say().providerReference);
        expect(await world.money(await world.payment(order))).toEqual(GIVEN);
        // Its record agrees again: nothing is left to look at.
        world.recordRefund(say());
        await world.hint(refund, "refund");
        await world.pass(HOUR);
        expect(await look()).toMatchObject({ state: "confirmed", trouble: null, asks: false });
      }
    }),
  );
  it(
    "that can't be read for a day, once we heard something else of it, is looked at by a person, and only until then (T56)",
    scripted(async (world) => {
      const { refund, look, say } = await sent(world);
      world.recordRefund(say());
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null, asks: false });
      await world.hint(refund, "refund");
      world.script.refund = new PartnerUnreadable("a question", "<html>…</html>");
      await world.pass(23 * HOUR);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null, asks: true });
      await world.pass(8 * HOUR);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: "mismatch", asks: true });
      world.recordRefund(say());
      await world.pass(DAY);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null, asks: false });
    }),
  );
  it(
    "however long it can't be read, one the partner refused stays refused, and asked about",
    scripted(async (world) => {
      const { refund, look, say } = await sent(world);
      world.recordRefund(say({ status: "failed", effectiveAt: null }));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "exception", trouble: "refused", asks: false });
      await world.hint(refund, "refund");
      world.script.refund = new PartnerUnreadable("a question", "<html>…</html>");
      await world.pass(DAY + 8 * HOUR);
      expect(await look()).toMatchObject({ state: "exception", trouble: "refused", asks: true });
    }),
  );
  it(
    "of two movements at once for one instruction, its first answer already says there's something to look at",
    scripted(async (world) => {
      const { order, look, say } = await sent(world);
      world.recordRefund(say(), say({ providerReference: "SIM-REF-TWICE" }));
      await world.pass(20 * SECOND);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: "mismatch" });
      expect(await world.money(await world.payment(order))).toEqual(GIVEN);
    }),
  );
  it(
    "that another sum went isn't taken back by its record alone: no other is made (T39)",
    scripted(async (world) => {
      const { look, say } = await sent(world);
      await world.tell(say({ amount: 4_999 }));
      world.recordRefund(say(FAILED));
      await world.pass(DAY);
      expect(await look()).toMatchObject({ state: "exception", trouble: "mismatch", asks: false });
    }),
  );
  it(
    "is still a refusal when it turned the instruction down, and then holds nothing of it",
    scripted(async (world) => {
      const { refund, look } = await owing(world);
      world.script.refund = { movements: [], declined: "NOT_ACCEPTED", raw: "turned down" };
      await world.work();
      expect(await look()).toMatchObject({ state: "exception", trouble: "refused", said: "failed" });
      world.recordRefund();
      await world.hint(refund, "refund");
      await world.pass(DAY);
      expect(await look()).toMatchObject({ state: "exception", trouble: "refused", sends: false, asks: false });
      expect(sendsOf(world, refund)).toBe(1);
    }),
  );
  it(
    "is never cleared by a second movement: what it said first is still to be looked at",
    scripted(async (world) => {
      const { order, look, say } = await sent(world);
      const wrong = say({ amount: 4_500, providerReference: "SIM-REF-WRONG" });
      world.recordRefund(wrong);
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "exception", trouble: "mismatch", asks: false });
      // The sum asked for went too, under another reference of its own.
      world.script.refund = new PartnerUnreachable("a silence");
      await world.tell(say());
      await world.work();
      expect(await look()).toMatchObject({ state: "confirmed", trouble: "mismatch", asks: true });
      world.recordRefund(wrong, say());
      await world.pass(DAY);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: "mismatch", asks: false });
      expect(await world.money(await world.payment(order))).toEqual(GIVEN);
      // The partner puts its record right, and a person asks.
      world.recordRefund(say());
      const finance = await someone(world, "finance");
      expect(readAs("reconcileStudioRefund", await verify(world, finance, await look()))).toMatchObject({
        reply: "answered",
        refund: { state: "confirmed", can_check: false },
      });
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null });
    }),
  );
  it(
    "is asked for before an instruction it said it never had goes again, and one it names never does",
    scripted(async (world) => {
      const { order, payment, of, say, holds, silent } = await recorded(world);
      await world.work();
      await holds(0);
      // Its payment in doubt, the instruction doesn't go again, and is asked about meanwhile.
      world.script.answer = new PartnerUnreachable("a silence");
      await world.hint(payment);
      await world.pass(2 * HOUR);
      expect(await of(0)).toMatchObject({ state: "submitted", sends: false, asks: false, said: "not_received" });
      await silent(0);
      await world.hint(await of(0), "refund");
      await world.pass(HOUR);
      expect(await of(0)).toMatchObject({ state: "submitted", sends: false, asks: true });
      // A message told of it, and its record has no trace of one: it never goes again, and is asked about on.
      await holds(0);
      await world.pass(HOUR);
      expect(await of(0)).toMatchObject({ trouble: "mismatch", sends: false, asks: true, said: "not_received" });
      // Said to be on its way: nothing goes again, whatever becomes of the payment.
      await holds(0, await say(0, PENDING));
      await world.tell(await say(0, PENDING));
      await world.pass(HOUR);
      expect(await of(0)).toMatchObject({ state: "submitted", trouble: null, sends: false, asks: false });
      world.script.answer = null;
      await world.pass(DAY);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", asks: false });
      expect(sendings(world)).toBe(1);
    }),
  );
  it(
    "about a refund we never sent, or don't know, is kept for a person",
    scripted(async (world) => {
      const { order, look, refund } = await owing(world);
      const merchant = await world.merchantOf(order);
      const early = await world.tell(world.refundMovement(refund, merchant));
      const unknown = await world.tell(world.refundMovement({ ...refund, reference: "NOBO-DY22" }, merchant));
      // Told before the worker sends it.
      await world.sql`UPDATE app.job SET run_at = run_at + interval '1 hour' WHERE kind = 'refund.follow'`;
      await world.work();
      expect(await world.outcomes([early, unknown])).toEqual(["unread", "unread"]);
      expect(await look()).toMatchObject({ state: "due" });
      expect(await world.money(await world.payment(order))).toEqual(OWED);
    }),
  );
  it(
    "without our reference is its refund's, once the partner named that movement for it",
    scripted(async (world) => {
      const { look, say } = await sent(world);
      await world.tell(say({ status: "pending", effectiveAt: null }));
      await world.work();
      await world.tell(say({ reference: null }));
      await world.work();
      expect(await look()).toMatchObject({ state: "submitted", asks: true });
      world.recordRefund(say());
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null });
    }),
  );
});

describe("made again once the partner refused it (T39, T41; F12)", () => {
  it(
    "is another, for the same sum, owed since the same hour, and the first is closed",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, price, order } = await paid(world);
      await world.plays.play("refund", payment.reference, "refused");
      await price(10_000);
      await world.pass(HOUR);
      const first = await only(world, payment);
      expect(first).toMatchObject({ state: "exception", trouble: "refused" });
      const key = randomUUID();
      const made = readAs("relaunchStudioRefund", await relaunch(world, finance, first, key));
      expect(made).toMatchObject({ state: "due", amount_xof: 5_000, reason: "price_difference", replaces: first.id });
      const [closed, second] = await refundsOf(world, payment);
      expect(closed).toMatchObject({ id: first.id, state: "resolved_unpaid", trouble: null });
      expect(second).toMatchObject({ id: made["id"], state: "due", amount: 5_000, replaces: first.id });
      expect(second?.reference).not.toBe(first.reference);
      const [since] = await world.sql<[{ same: boolean }]>`
        SELECT count(DISTINCT owed_since) = 1 AS same FROM app.refund WHERE debit_id = ${payment.debit}`;
      expect(since.same).toBe(true);
      // Pressed again: the same answer to the same key, and nothing more to make with another.
      expect((await relaunch(world, finance, first, key)).json()).toMatchObject({ id: made["id"] });
      expect(await refusal(relaunch(world, finance, first))).toEqual([409, "VERSION_CONFLICT"]);
      expect(await refusal(relaunch(world, finance, closed as SeenRefund))).toEqual([409, "STATE_CONFLICT"]);
      await world.pass(MINUTE);
      expect((await refundsOf(world, payment)).map(({ state }) => state)).toEqual(["resolved_unpaid", "confirmed"]);
      expect(await world.money(await world.payment(order))).toEqual(GIVEN);
    }),
  );
  it(
    "is refused while anything else than a refusal is known of it, and nothing leaves",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { look, say, refund } = await sent(world);
      const cannot = async () => {
        expect(await refusal(relaunch(world, finance, await look()))).toEqual([409, "STATE_CONFLICT"]);
      };
      await cannot();
      world.recordRefund(say({ status: "unknown", effectiveAt: null }));
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ trouble: "unknown_status" });
      await cannot();
      world.recordRefund(say({ status: "failed", effectiveAt: null }));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ trouble: "refused" });
      // A message says it went after all: until its record settles that, no other is made.
      world.script.refund = new PartnerUnreachable("a silence");
      await world.hint(refund, "refund");
      await world.work();
      expect(await look()).toMatchObject({ trouble: "refused", asks: true });
      await cannot();
      expect(await world.sql`SELECT 1 FROM app.refund WHERE replaces = ${refund.id}`).toHaveLength(0);
      expect(sendsOf(world, refund)).toBe(1);
    }),
  );
  it(
    "waits, unsent, while the first is in doubt again, and for good once it's said to have been paid",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, look, say, refund } = await sent(world);
      world.recordRefund(say({ status: "failed", effectiveAt: null }));
      await world.pass(HOUR);
      expect((await relaunch(world, finance, await look())).statusCode).toBe(201);
      // Before the worker sends the second.
      world.holdRefunds();
      await world.sql`UPDATE app.job SET run_at = run_at + interval '1 minute'
                      WHERE kind = 'refund.follow' AND subject_id <> ${refund.id}`;
      await world.tell(say());
      await world.pass(HOUR);
      const [first, second] = await refundsOf(world, payment);
      expect(first).toMatchObject({ state: "resolved_unpaid", asks: true });
      expect(second).toMatchObject({ state: "due", sends: true });
      world.recordRefund(say());
      await world.pass(DAY);
      const [settled, never] = await refundsOf(world, payment);
      expect(settled).toMatchObject({ state: "resolved_unpaid", trouble: "mismatch", asks: false });
      expect(never).toMatchObject({ state: "due", sends: true });
      expect(world.askedBack.filter((each) => each.startsWith("send"))).toEqual([`send ${refund.reference}`]);
    }),
  );
  it(
    "isn't, twice over: with the first said to have been paid, a third is neither offered nor sent",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { of, say, holds, payment } = await recorded(world);
      await holds(0, await say(0, FAILED));
      await world.pass(HOUR);
      expect((await relaunch(world, finance, await of(0))).statusCode).toBe(201);
      await holds(1, await say(1, FAILED));
      await world.pass(HOUR);
      expect(await of(1)).toMatchObject({ state: "exception", trouble: "refused" });
      await holds(0, await say(0));
      await world.tell(await say(0));
      await world.pass(HOUR);
      expect(await of(0)).toMatchObject({ state: "resolved_unpaid", trouble: "mismatch" });
      expect(
        readAs("getStudioRefund", await ask(world, finance, "GET", `/v1/studio/refunds/${(await of(1)).id}`)),
      ).toMatchObject({
        trouble: "refused",
        can_resend: false,
        can_check: true,
      });
      expect(await refusal(relaunch(world, finance, await of(1)))).toEqual([409, "STATE_CONFLICT"]);
      expect(await refundsOf(world, payment)).toHaveLength(2);
      expect(sendings(world)).toBe(2);
    }),
  );
  it(
    "goes once the first, said to be on its way after all, has failed for good",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { of, say, holds } = await recorded(world);
      await holds(0, await say(0, FAILED));
      await world.pass(HOUR);
      expect((await relaunch(world, finance, await of(0))).statusCode).toBe(201);
      await world.sql`UPDATE app.job SET run_at = run_at + interval '1 minute'
                      WHERE kind = 'refund.follow' AND subject_id <> ${(await of(0)).id}`;
      const other = await say(0, { ...PENDING, providerReference: "SIM-REF-AGAIN" });
      await holds(0, await say(0, FAILED), other);
      await world.tell(other);
      await world.pass(HOUR);
      expect(await of(0)).toMatchObject({ state: "resolved_unpaid", trouble: "mismatch" });
      expect(await of(1)).toMatchObject({ state: "due", sends: true });
      await holds(0, await say(0, FAILED), { ...other, ...FAILED });
      await world.tell({ ...other, ...FAILED });
      await holds(1, await say(1));
      await world.pass(DAY);
      expect(await of(0)).toMatchObject({ state: "resolved_unpaid", trouble: null, asks: false });
      expect(await of(1)).toMatchObject({ state: "confirmed", trouble: null });
      expect(sendings(world)).toBe(2);
    }),
  );
  it(
    "is made once when two press at the same moment (T24)",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, order, look, say } = await sent(world);
      world.recordRefund(say({ status: "failed", effectiveAt: null }));
      await world.pass(HOUR);
      const seen = await look();
      const answers: number[] = [];
      const press = async () => {
        answers.push((await relaunch(world, finance, seen)).statusCode);
      };
      await inTurn(world, order, [press, press, press]);
      expect(answers).toEqual([201, 409, 409]);
      expect((await refundsOf(world, payment)).map(({ state }) => state)).toEqual(["resolved_unpaid", "due"]);
    }),
  );
  it(
    "or confirmed at that moment: whichever comes first, one sum goes back",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      for (const pressFirst of [true, false]) {
        const { payment, order, look, say } = await sent(world);
        world.recordRefund(say({ status: "failed", effectiveAt: null }));
        await world.pass(HOUR);
        const seen = await look();
        world.recordRefund(say());
        await world.tell(say());
        let status = 0;
        const both = [
          async () => void (status = (await relaunch(world, finance, seen)).statusCode),
          () => world.work(),
        ];
        await inTurn(world, order, pressFirst ? both : both.toReversed());
        expect(status).toBe(pressFirst ? 201 : 409);
        await world.pass(DAY);
        const all = await refundsOf(world, payment);
        expect(all.map(({ state, trouble }) => [state, trouble])).toEqual(
          pressFirst
            ? [
                ["resolved_unpaid", "mismatch"],
                ["due", null],
              ]
            : [["confirmed", null]],
        );
        expect(world.askedBack.filter((each) => each === `send ${all.at(-1)?.reference ?? ""}`)).toHaveLength(
          pressFirst ? 0 : 1,
        );
      }
    }),
  );
});

describe("what's left of a payment that may have given back more than we count (T39; F12)", () => {
  it(
    "waits, unsent, until the partner's record says what left",
    scripted(async (world) => {
      const { of, say, holds, end } = await recorded(world);
      const twice = await say(0, { providerReference: "SIM-REF-TWICE" });
      await holds(0, await say(0), twice);
      await world.pass(HOUR);
      expect(await of(0)).toMatchObject({ state: "confirmed", trouble: "mismatch" });
      await end("not_supplied");
      await world.pass(DAY);
      expect(await of(1)).toMatchObject({ state: "due", amount: 10_000, sends: true });
      expect(sendings(world)).toBe(1);
      // The second had failed.
      await holds(0, await say(0), { ...twice, ...FAILED });
      await world.hint(await of(0), "refund");
      await holds(1, await say(1));
      await world.pass(DAY);
      expect((await of(0)).trouble).toBeNull();
      expect(await of(1)).toMatchObject({ state: "confirmed" });
      expect(sendings(world)).toBe(2);
    }),
  );
});

describe("a person's « Vérifier » (T41; F16; UX10)", () => {
  it(
    "asks about this very instruction, at most once every fifteen seconds, and never sends one",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { refund, look, say } = await sent(world);
      const before = world.askedBack.length;
      const press = async () => readAs("reconcileStudioRefund", await verify(world, finance, refund))["reply"];
      expect(await press()).toBe("asked_recently");
      world.clock.advance(15 * SECOND);
      expect(await press()).toBe("unreachable");
      expect(await press()).toBe("asked_recently");
      world.clock.advance(15 * SECOND);
      world.recordRefund(say());
      expect(await press()).toBe("answered");
      expect(await press()).toBe("nothing_to_ask");
      expect(world.askedBack.slice(before)).toEqual(Array(2).fill(`lookup ${refund.reference}`));
      expect(await look()).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "never sends again the one the partner says it never had: the worker does",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { refund, look, say } = await sent(world);
      world.recordRefund();
      world.clock.advance(HOUR);
      const press = async () => readAs("reconcileStudioRefund", await verify(world, finance, refund))["reply"];
      expect(await press()).toBe("answered");
      expect(await look()).toMatchObject({ state: "submitted", sends: true });
      world.clock.advance(15 * SECOND);
      expect(await press()).toBe("answered");
      expect(sendsOf(world, refund)).toBe(1);
      world.recordRefund(say());
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed" });
      expect(sendsOf(world, refund)).toBe(2);
    }),
  );
  it(
    "asks nothing before it's sent, and leaves the sending to the worker",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { refund, look } = await owing(world);
      expect(readAs("reconcileStudioRefund", await verify(world, finance, refund))).toMatchObject({
        reply: "nothing_to_ask",
        refund: { state: "due", can_check: false },
      });
      expect(world.askedBack).toEqual([]);
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "asks again about one the partner refused, and finds it if it went after all",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { look, say, refund } = await sent(world);
      world.recordRefund(say({ status: "failed", effectiveAt: null }));
      await world.pass(HOUR);
      world.recordRefund(say());
      expect(readAs("reconcileStudioRefund", await verify(world, finance, refund))).toMatchObject({
        reply: "answered",
        refund: { state: "confirmed", can_resend: false },
      });
      expect(await look()).toMatchObject({ state: "confirmed" });
      // An operator's question is a step of the history, with their name.
      const asks = await world.sql`
        SELECT by_operator, note FROM app.refund_event WHERE refund_id = ${refund.id} AND kind = 'asked'`;
      expect([...asks]).toEqual([{ by_operator: finance, note: "L’acheteur dit n’avoir rien reçu." }]);
    }),
  );
  it.each([
    ["a message heard and not read yet", false],
    ["a message heard and applied", true],
  ])("asked during the worker's own question, its older answer settles nothing after %s", (_, applied) =>
    scripted(async (world) => {
      const { look, say, payment } = await sent(world);
      world.recordRefund(say(FAILED));
      const honest = { ...world.partner };
      // Its record is read, and before the answer is here the money goes, and a message says so.
      world.partner.lookupRefund = async (reference) => {
        world.partner.lookupRefund = (again) => honest.lookupRefund(again);
        const answer = await honest.lookupRefund(reference);
        await world.tell(say(PENDING));
        if (applied) await world.work();
        return answer;
      };
      world.clock.advance(20 * SECOND);
      expect(await askRefund({ sql: world.sql, clock: world.clock }, world.partner, (await look()).id, "worker")).toBe(
        "answered",
      );
      expect(await look()).toMatchObject({ state: "submitted", trouble: null });
      expect(await refundsOf(world, payment)).toHaveLength(1);
    })(),
  );
});

describe("a payment taken back: its buyer has all their money again (spec §17; T39; F10)", () => {
  it(
    "cancels a refund that never left",
    trial(async (world) => {
      const { payment, order, look } = await owing(world);
      await world.plays.takeBack(payment.theirs ?? "");
      await world.sql`UPDATE app.job SET run_at = run_at + interval '1 minute' WHERE kind = 'refund.follow'`;
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "cancelled", trouble: null, sends: false });
      expect(world.askedBack).toEqual([]);
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: null });
      expect(await world.money(await world.payment(order))).toEqual({});
    }),
  );
  it(
    "and one the partner refused, which nobody can make again",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, order, price } = await paid(world);
      await world.plays.play("refund", payment.reference, "refused");
      await price(10_000);
      await world.pass(HOUR);
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(HOUR);
      const refund = await only(world, payment);
      expect(refund).toMatchObject({ state: "cancelled", trouble: null });
      expect(await refusal(relaunch(world, finance, refund))).toEqual([409, "STATE_CONFLICT"]);
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: null });
      expect(await world.money(await world.payment(order))).toEqual({});
    }),
  );
  it.each([
    ["late_success", "confirmed", { partner_clearing: -5_000, reversals_to_allocate: 5_000 }, "taken_back"],
    ["silent_then_refused", "cancelled", {}, null],
  ] as const)("waits for one on its way: %s", (outcome, state, money, trouble) =>
    trial(async (world) => {
      const { payment, order, price } = await paid(world);
      await world.plays.play("refund", payment.reference, outcome);
      await price(10_000);
      await world.pass(MINUTE);
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      // The shop's share, never handed over, covers what it can. The rest waits for the refund.
      expect(await only(world, payment)).toMatchObject({ state: "submitted" });
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: "taken_back" });
      expect(await world.money(await world.payment(order))).toEqual({
        buyer_refund_payable: 5_000,
        reversals_to_allocate: 5_000,
      });
      await world.pass(2 * HOUR);
      expect(await only(world, payment)).toMatchObject({ state });
      const now = await world.payment(order);
      // Confirmed: the buyer has that sum twice, and someone has to bear it (slices 7 and 9).
      expect(now).toMatchObject({ state: "reversed", trouble });
      expect(await world.money(now)).toEqual(money);
    })(),
  );
  it.each([
    ["says a code nobody mapped", { status: "unknown", code: "X-9", effectiveAt: null }, "unknown_status"],
    ["moved another sum", { amount: 4_500 }, "mismatch"],
  ] as const)("waits for one whose partner %s", (_, over, trouble) =>
    scripted(async (world) => {
      const { order, payment, look, say } = await sent(world);
      world.recordRefund(say(over));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "exception", trouble });
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "exception", trouble });
      expect(await world.money(await world.payment(order))).toEqual({
        buyer_refund_payable: 5_000,
        reversals_to_allocate: 5_000,
      });
    })(),
  );
  it(
    "waits for one it refused, while something heard since is still to be asked about",
    scripted(async (world) => {
      const { order, payment, of, say, holds, silent } = await recorded(world);
      await holds(0, await say(0, FAILED));
      await world.pass(HOUR);
      await silent(0);
      await world.hint(await of(0), "refund");
      await world.work();
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(await of(0)).toMatchObject({ state: "exception", trouble: "refused", asks: true });
      await holds(0, await say(0));
      await world.pass(DAY);
      // It went, and the payment was taken back: the buyer has that sum twice, and the books say so.
      expect(await of(0)).toMatchObject({ state: "confirmed", trouble: null });
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: "taken_back" });
      expect(await world.money(await world.payment(order))).toEqual({
        partner_clearing: -5_000,
        reversals_to_allocate: 5_000,
      });
    }),
  );
  it(
    "waits for every one on its way, and for the last to end",
    scripted(async (world) => {
      const { order, payment, of, say, holds, end } = await recorded(world);
      await holds(0, await say(0, PENDING));
      await world.pass(MINUTE);
      await end("not_supplied");
      await world.pass(SECOND);
      await holds(1, await say(1, PENDING));
      await world.pass(MINUTE);
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      const both = { buyer_refund_payable: 15_000, reversals_to_allocate: 15_000 };
      expect(await world.money(await world.payment(order))).toEqual(both);
      await holds(0, await say(0, FAILED));
      await world.pass(DAY);
      expect(await of(0)).toMatchObject({ state: "cancelled" });
      expect(await world.money(await world.payment(order))).toEqual({
        buyer_refund_payable: 10_000,
        reversals_to_allocate: 10_000,
      });
      await holds(1, await say(1));
      await world.pass(DAY);
      expect(await of(1)).toMatchObject({ state: "confirmed" });
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: "taken_back" });
      expect(await world.money(await world.payment(order))).toEqual({
        partner_clearing: -10_000,
        reversals_to_allocate: 10_000,
      });
    }),
  );
  it(
    "after it was given back, the buyer has it twice, and nothing is made up",
    trial(async (world) => {
      const { payment, order, look } = await owing(world);
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed" });
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(await look()).toMatchObject({ state: "confirmed", trouble: null });
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: "taken_back" });
      expect(await world.money(await world.payment(order))).toEqual({
        partner_clearing: -5_000,
        reversals_to_allocate: 5_000,
      });
    }),
  );
  it(
    "keeps the shop's share of what it handed over",
    trial(async (world) => {
      const { payment, order, price, handOver } = await paid(world);
      await world.plays.play("refund", payment.reference, "refused");
      await price(10_000);
      expect(await handOver()).toBe(true);
      await world.pass(HOUR);
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      expect(await only(world, payment)).toMatchObject({ state: "cancelled" });
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: "taken_back" });
      expect(await world.money(await world.payment(order))).toEqual({
        conditional_merchant_payable: 10_000,
        reversals_to_allocate: 10_000,
      });
    }),
  );
  it(
    "keeps it too when a refund on its way ends after the handover, without paying",
    scripted(async (world) => {
      const { payment, order, handOver, of, say, holds } = await recorded(world);
      expect(await handOver()).toBe(true);
      await holds(0, await say(0, PENDING));
      await world.pass(MINUTE);
      await world.plays.takeBack(payment.theirs ?? "");
      await world.pass(MINUTE);
      await holds(0, await say(0, FAILED));
      await world.pass(DAY);
      expect(await of(0)).toMatchObject({ state: "cancelled" });
      expect(await world.money(await world.payment(order))).toEqual({
        conditional_merchant_payable: 10_000,
        reversals_to_allocate: 10_000,
      });
    }),
  );
});
