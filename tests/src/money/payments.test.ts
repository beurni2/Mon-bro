// Payments, from « Payer » to their end, on the partner's word (spec §11, §15, §17; T33 to T35, T38, T40, T41, T55,
// T56; F01, F03, F04, F05, F10 and F13, their money; FQ25; docs/plans/stage-4-payments.md). After each test the books are
// read (./payment-world.ts, `trialOn`).
import {
  endOrder,
  gapMs,
  handOver,
  lockOrder,
  OUTCOME_NAMES,
  PartnerUnreachable,
  PartnerUnreadable,
  type Movement,
  setFinalPrice,
  type EndedBecause,
  type OutcomeName,
} from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { removeOrders } from "./orders.ts";
import { asked, DAY, HOUR, inTurn, MINUTE, SECOND, trialOn, type PaymentWorld, type Seen } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
const end = (world: PaymentWorld, orderId: string, because: EndedBecause) =>
  world.sql.begin(async (tx) => endOrder(tx, await lockOrder(tx, orderId), because, world.now()));
const price = (world: PaymentWorld, orderId: string, xof: number) =>
  world.sql.begin(async (tx) => setFinalPrice(tx, await lockOrder(tx, orderId), xof, world.now()));
const orderAt = async (world: PaymentWorld, orderId: string) => {
  const [row] = await world.sql`SELECT state, ended_because AS because FROM app.paid_order WHERE id = ${orderId}`;
  return row;
};

describe("every way the partner can answer, to its end", () => {
  type End = readonly [state: string, trouble?: string];
  /** How each ends after three days: hearing its messages and its answers, its answers alone, and its messages alone. */
  const ENDS: Readonly<
    Record<Exclude<OutcomeName, "account_closed">, readonly [both: End, answers: End, messages: End]>
  > = {
    success: [["confirmed"], ["confirmed"], ["confirmed"]],
    // A message that says anything else than that the money moved isn't believed alone: the server goes on asking.
    refused: [["failed"], ["failed"], ["pending"]],
    // It says so as it's asked.
    declined: [["failed"], ["failed"], ["failed"]],
    silent_then_success: [["confirmed"], ["confirmed"], ["confirmed"]],
    silent_then_refused: [["failed"], ["failed"], ["pending"]],
    late_success: [["confirmed"], ["confirmed"], ["confirmed"]],
    two_days: [["confirmed"], ["confirmed"], ["confirmed"]],
    never_received: [["failed"], ["failed"], ["pending"]],
    message_twice: [["confirmed"], ["confirmed"], ["confirmed"]],
    messages_out_of_order: [["confirmed"], ["confirmed"], ["confirmed"]],
    messages_disagree: [["confirmed"], ["confirmed"], ["confirmed"]],
    bare_message: [["confirmed"], ["confirmed"], ["pending"]],
    no_message: [["confirmed"], ["confirmed"], ["pending"]],
    wrong_amount: [
      ["to_verify", "wrong_amount"],
      ["to_verify", "wrong_amount"],
      ["to_verify", "wrong_amount"],
    ],
    debited_twice: [["confirmed"], ["confirmed"], ["confirmed"]],
    // It says so as it's asked, then in each message, which isn't believed alone.
    unmapped_code: [
      ["to_verify", "unknown_status"],
      ["to_verify", "unknown_status"],
      ["to_verify", "unknown_status"],
    ],
  };
  const WAYS = [
    { name: "its messages and its answers", hears: { messages: true, answers: true } },
    { name: "its answers alone", hears: { messages: false, answers: true } },
    { name: "its messages alone", hears: { messages: true, answers: false } },
  ] as const;

  // A payout alone goes to an account.
  const PLAYED = OUTCOME_NAMES.filter((outcome) => outcome !== "account_closed");
  for (const outcome of PLAYED)
    for (const [index, { name, hears }] of WAYS.entries()) {
      const [state, trouble = null] = ENDS[outcome][index] ?? ["?"];
      it(
        `${outcome}, by ${name}: ${[state, trouble].filter(Boolean).join(", ")}`,
        trial(
          async (world) => {
            const order = await world.order();
            const { id } = await world.start(order);
            const [started] = await world.payments(order);
            await world.plays.play("collection", started?.reference ?? "", outcome);
            await world.pass(3 * DAY);
            const [payment, ...repeats] = await world.payments(order);
            expect(payment).toMatchObject({ id, state, trouble, pays: state === "confirmed" });
            expect(repeats.map((repeat) => [repeat.state, repeat.repeats, repeat.pays])).toEqual(
              outcome === "debited_twice" ? [["confirmed", id, false]] : [],
            );
            // It's told once to debit, whatever became of the call.
            expect(world.asked.filter((each) => each.startsWith("start"))).toHaveLength(1);
          },
          hears,
          !(hears.messages && !hears.answers && state === "pending"),
        ),
      );
    }
});

describe("starting a payment (T33; F01)", () => {
  it(
    "makes one, whatever presses again, and writes it before the partner is called",
    trial(async (world) => {
      const order = await world.order();
      const first = await world.start(order);
      expect(first.outcome).toBe("started");
      expect(await world.start(order)).toEqual({ outcome: "found", id: first.id });
      expect(world.asked).toEqual([]);
      await world.pass(5 * SECOND);
      expect(await world.start(order)).toEqual({ outcome: "found", id: first.id });
      const payment = await world.payment(order);
      expect(world.asked).toEqual([`start ${payment.reference}`]);
      expect(await world.steps(first.id)).toEqual(["created", "sent", "answered pending"]);
      await world.pass(MINUTE);
      expect(await world.start(order)).toEqual({ outcome: "paid", id: "" });
      expect(await world.payment(order)).toMatchObject({ id: first.id, state: "confirmed", pays: true });
    }),
  );
  it(
    "makes another once the first has failed",
    trial(async (world) => {
      const order = await world.order();
      const first = await world.start(order);
      await world.plays.play("collection", (await world.payment(order)).reference, "refused");
      await world.pass(MINUTE);
      const second = await world.start(order);
      expect(second.outcome).toBe("started");
      expect(second.id).not.toBe(first.id);
      await world.pass(MINUTE);
      expect((await world.payments(order)).map(({ state, pays }) => [state, pays])).toEqual([
        ["failed", false],
        ["confirmed", true],
      ]);
    }),
  );
  it(
    "never starts one for an order that ended",
    trial(async (world) => {
      const order = await world.order();
      expect(await end(world, order, "no_place")).toBe(true);
      expect(await world.start(order)).toEqual({ outcome: "not_open", id: "" });
    }),
  );
  it(
    "never asks for money for an order that ended before the call left",
    trial(async (world) => {
      const order = await world.order();
      const { id } = await world.start(order);
      await end(world, order, "buyer_cancelled");
      await world.pass(HOUR);
      expect(world.asked).toEqual([]);
      expect(await world.payment(order)).toMatchObject({ id, state: "failed", debit: null });
      expect(await world.steps(id)).toEqual(["created", "failed"]);
    }),
  );
});

describe("a debit that comes too late, or twice, goes back whole (T35; F05)", () => {
  /** The one refund of a payment whose money is all given back. */
  const wentBack = async (world: PaymentWorld, payment: Seen) => {
    expect(await world.money(payment)).toEqual({});
    const [refund, ...others] = await world.refunds(payment.debit ?? "");
    expect(others).toEqual([]);
    return { amount: refund?.amount, reason: refund?.reason, state: refund?.state };
  };
  it(
    "is confirmed as taken after its order ended, and owed back",
    trial(async (world) => {
      const order = await world.order();
      await world.start(order);
      await world.plays.play("collection", (await world.payment(order)).reference, "late_success");
      await world.pass(15 * MINUTE);
      expect(await end(world, order, "no_place")).toBe(true);
      await world.pass(HOUR);
      const payment = await world.payment(order);
      expect(payment).toMatchObject({ state: "confirmed", pays: false });
      expect(await wentBack(world, payment)).toEqual({ amount: 15_000, reason: "no_place", state: "confirmed" });
    }),
  );
  it(
    "pays once when the partner debits twice for one instruction",
    trial(async (world) => {
      const order = await world.order();
      await world.start(order);
      await world.plays.play("collection", (await world.payment(order)).reference, "debited_twice");
      await world.pass(HOUR);
      const [first, second] = await world.payments(order);
      if (first === undefined || second === undefined) throw new Error("two payments");
      expect(await world.money(first)).toEqual({ partner_clearing: 15_000, customer_funds_pending: 15_000 });
      expect(await wentBack(world, second)).toEqual({ amount: 15_000, reason: "no_place", state: "confirmed" });
      expect(await world.refunds(first.debit ?? "")).toEqual([]);
      expect(second.reference).not.toBe(first.reference);
      expect((await world.steps(second.id))[0]).toBe("created");
    }),
  );
  it(
    "goes back even if the order waits, once its buyer was told it had failed",
    trial(async (world) => {
      const order = await world.order();
      await world.start(order);
      const { reference } = await world.payment(order);
      await world.plays.play("collection", reference, "never_received");
      await world.pass(5 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "failed", said: "not_received" });
      // Its call arrives after all.
      const merchant = await world.merchantOf(order);
      await world.partner.startCollection({ reference, amount: 15_000, merchant });
      await world.pass(HOUR);
      const payment = await world.payment(order);
      expect(payment).toMatchObject({ state: "confirmed", pays: false });
      expect(await wentBack(world, payment)).toEqual({ amount: 15_000, reason: "no_place", state: "confirmed" });
      expect((await world.start(order)).outcome).toBe("started");
    }),
  );
});

describe("what the partner says again, late, or against itself (T34, T56; F03, F04)", () => {
  it(
    "the same message twice is one entry (F03)",
    trial(
      async (world) => {
        const { order, payment, say } = await asked(world);
        await world.tell(say(), "evt-one");
        await world.work();
        const before = await world.payment(order);
        await world.tell(say(), "evt-one");
        await world.work();
        expect(await world.payment(order)).toEqual(before);
        expect((await world.steps(payment.id)).filter((step) => step === "heard confirmed")).toHaveLength(1);
      },
      undefined,
      false,
    ),
  );
  it(
    "« in progress » after « confirmed » undoes nothing, and nobody is asked (F04)",
    trial(
      async (world) => {
        const { order, payment, say } = await asked(world);
        await world.tell(say());
        await world.tell(say({ status: "pending", effectiveAt: null }));
        await world.work();
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", said: "confirmed", asks: false });
        expect(await world.steps(payment.id)).toEqual(expect.arrayContaining(["heard pending", "confirmed"]));
      },
      undefined,
      false,
    ),
  );
  it(
    "a refusal after « confirmed » has the record asked, and the record stands (F04)",
    trial(
      async (world) => {
        const { order, payment, say } = await asked(world);
        const done = say();
        await world.tell(done);
        await world.work();
        await world.tell({ ...done, status: "failed" });
        const questions = world.asked.length;
        await world.pass(0);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", said: "failed", asks: true });
        world.record(done);
        await world.pass(3 * MINUTE);
        expect(world.asked.length).toBeGreaterThan(questions);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", said: "confirmed", asks: false });
        expect(await world.steps(payment.id)).toEqual(
          expect.arrayContaining(["heard confirmed", "heard failed", "answered confirmed"]),
        );
      },
      undefined,
      false,
    ),
  );
  it(
    "a refusal before « confirmed » has the record asked too, once the money is taken in (F04)",
    trial(
      async (world) => {
        const { order, say } = await asked(world);
        const done = say();
        await world.tell({ ...done, status: "failed" });
        await world.work();
        expect(await world.payment(order)).toMatchObject({ state: "pending", said: "failed" });
        await world.tell(done);
        await world.work();
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true, asks: true });
        world.record(done);
        await world.pass(3 * MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true, asks: false });
      },
      undefined,
      false,
    ),
  );
  it(
    "a record that contradicts what was posted has a person look, and undoes nothing",
    trial(
      async (world) => {
        const { order, say } = await asked(world);
        const done = say();
        await world.tell(done);
        await world.work();
        await world.tell({ ...done, status: "failed" });
        world.record({ ...done, status: "failed" });
        // Its record may be behind: it has two minutes to say what its message said.
        await world.pass(MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, asks: true });
        await world.pass(2 * MINUTE);
        const payment = await world.payment(order);
        expect(payment).toMatchObject({ state: "to_verify", trouble: "answers_disagree", pays: true, asks: false });
        expect(await world.money(payment)).toEqual({ partner_clearing: 15_000, customer_funds_pending: 15_000 });
        // It corrects itself later.
        world.record(done);
        await world.pass(7 * HOUR);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
      },
      undefined,
      false,
    ),
  );
  it(
    "a record that no longer holds what it took, or says another sum, has a person look",
    trial(
      async (world) => {
        for (const change of [null, { amount: 14_000 }, { currency: "EUR" }, { merchant: "another" }]) {
          const { order, payment, say } = await asked(world);
          const done = say({ providerReference: `SIM-${payment.reference}` });
          await world.tell(done);
          await world.work();
          await world.tell({ ...done, status: "failed" });
          world.record(...(change === null ? [] : [{ ...done, ...change }]));
          await world.pass(3 * MINUTE);
          expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
        }
      },
      undefined,
      false,
    ),
  );
  it(
    "a failed payment that the record brings back into doubt is asked about until it says how it ends",
    trial(
      async (world) => {
        const { order, say } = await asked(world);
        const refused = say({ status: "failed" });
        world.record(refused);
        await world.pass(MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "failed" });
        const second = await world.start(order);
        expect(second.outcome).toBe("started");
        await world.tell(say({ status: "pending", effectiveAt: null }));
        await world.pass(0);
        expect((await world.payments(order))[0]).toMatchObject({ state: "failed", asks: false });
        await world.tell(say({ status: "unknown" }));
        world.record(say({ status: "pending", effectiveAt: null }));
        await world.pass(MINUTE);
        expect((await world.payments(order))[0]).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      },
      undefined,
      false,
    ),
  );
  it(
    "an answer that something else overtook proves no more than a message",
    trial(
      async (world) => {
        const { order, say } = await asked(world);
        const done = say();
        const lookup = world.partner.lookupCollection.bind(world.partner);
        world.record(say({ status: "pending", effectiveAt: null }));
        // The confirmation arrives while the question is on its way back.
        world.partner.lookupCollection = async (reference) => {
          const answer = await lookup(reference);
          await world.tell(done);
          await world.sql`UPDATE app.job SET run_at = ${"2027-01-04T07:00:00Z"} WHERE kind = 'partner.message' AND state = 'queued'`;
          await world.work();
          return answer;
        };
        await world.pass(20 * SECOND);
        world.partner.lookupCollection = lookup;
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, said: "confirmed" });
      },
      undefined,
      false,
    ),
  );
  it(
    "an answer that can't be read is kept, and the payment is to be checked until one can",
    trial(
      async (world) => {
        const { order, payment, say } = await asked(world);
        world.script.answer = new PartnerUnreadable("a question", "<html>…</html>");
        await world.pass(MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "unknown_status" });
        const [kept] = await world.sql<[{ raw: string; readable: boolean }]>`
          SELECT convert_from(raw, 'UTF8') AS raw, readable FROM app.partner_answer WHERE reference = ${payment.reference} LIMIT 1`;
        expect(kept).toEqual({ raw: "<html>…</html>", readable: false });
        world.record(say());
        await world.pass(2 * MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
      },
      undefined,
      false,
    ),
  );
  it.each<[string, (now: bigint) => Partial<Movement>]>([
    ["in 1970", () => ({ effectiveAt: 0n })],
    ["the day before Mon Bro's first", () => ({ effectiveAt: BigInt(Date.UTC(2026, 10, 30, 23)) * 1000n })],
    ["in two hours", (now) => ({ effectiveAt: now + 7_200_000_000n })],
    ["in the year 58993", () => ({ effectiveAt: BigInt(Date.UTC(58_993, 0, 1)) * 1000n })],
    ["back in two hours", (now) => ({ status: "reversed", reversedAt: now + 7_200_000_000n })],
  ])("money it says moved %s is an answer that can't be read, and no day is asked for since (T56)", (_, when) =>
    trial(
      async (world) => {
        const { order, payment, say } = await asked(world);
        const wrong = say(when(world.now().epochMicroseconds));
        // Its message tells nothing whole: the partner is asked, and its record says the same.
        world.record(wrong);
        await world.tell(wrong);
        await world.pass(MINUTE);
        const doubted = await world.payment(order);
        expect(doubted).toMatchObject({ state: "to_verify", trouble: "unknown_status", debit: null });
        const told = await world.sql<{ readable: boolean; whole: boolean }[]>`
          SELECT DISTINCT a.readable, m.said IS NOT NULL AS whole
          FROM app.partner_answer a, app.partner_message m
          WHERE a.reference = ${payment.reference} AND m.about_reference = ${payment.reference}`;
        expect([...told]).toEqual([{ readable: false, whole: false }]);
        // It corrects its record: the payment is the buyer's.
        world.record(say());
        await world.pass(2 * MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
      },
      undefined,
      false,
    )(),
  );
  it(
    "money its clock dates an hour ahead of ours is read (T1)",
    trial(
      async (world) => {
        const { order, say } = await asked(world);
        const ahead = say({ effectiveAt: world.now().epochMicroseconds + 3_600_000_000n });
        world.record(ahead);
        await world.tell(ahead);
        await world.work();
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
      },
      undefined,
      false,
    ),
  );
  it(
    "money for another shop, in another currency or of another kind is never this payment's",
    trial(
      async (world) => {
        const changes = [
          { currency: "EUR" },
          { merchant: "another" },
          { merchant: null },
          { kind: "refund" },
          // A refusal of something else says nothing of this payment either.
          { merchant: "another", status: "failed" },
        ] as const;
        for (const change of changes) {
          const { order, payment, say } = await asked(world);
          const theirs = `SIM-${payment.reference}`;
          await world.tell(say({ providerReference: theirs, ...change }));
          await world.work();
          expect(await world.payment(order)).toMatchObject({ state: "pending", debit: null });
          world.record(say({ providerReference: theirs, ...change }));
          await world.pass(MINUTE);
          expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "mismatch", debit: null });
          expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
          world.record(say({ providerReference: theirs }));
          await world.pass(HOUR);
          expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
        }
      },
      undefined,
      false,
    ),
  );
  it(
    "one debit named under two payments pays the first alone",
    trial(
      async (world) => {
        const one = await asked(world);
        const other = await asked(world);
        await world.tell(one.say());
        await world.work();
        await world.tell(other.say());
        await world.work();
        expect(await world.payment(one.order)).toMatchObject({ state: "confirmed", pays: true, asks: true });
        expect(await world.payment(other.order)).toMatchObject({ debit: null, pays: false, asks: false });
      },
      undefined,
      false,
    ),
  );
});

describe("another sum, and a debit nobody asked for (F13)", () => {
  it(
    "is posted as what was taken, unexplained, and pays nothing",
    trial(async (world) => {
      const order = await world.order();
      await world.start(order);
      await world.plays.play("collection", (await world.payment(order)).reference, "wrong_amount");
      await world.pass(HOUR);
      const payment = await world.payment(order);
      expect(payment).toMatchObject({ state: "to_verify", trouble: "wrong_amount", taken: 14_500, pays: false });
      expect(await world.money(payment)).toEqual({ partner_clearing: 14_500, unexplained_funds: 14_500 });
      // Nobody pays twice while it's looked into, and the partner has no more to say.
      expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
      const questions = world.asked.length;
      await world.pass(DAY);
      expect(world.asked).toHaveLength(questions);
    }),
  );
  it(
    "has a payment without an order, once, whatever is said again",
    trial(async (world) => {
      const theirs = await world.plays.debitUnasked(null, 2_500);
      await world.pass(MINUTE);
      const [payment, ...others] = await world.payments(null);
      expect(others).toEqual([]);
      expect(payment).toMatchObject({ state: "to_verify", trouble: "not_asked", taken: 2_500, theirs, pays: false });
      if (payment === undefined) throw new Error("one payment");
      expect(await world.money(payment)).toEqual({ partner_clearing: 2_500, unexplained_funds: 2_500 });
      await world.plays.takeBack(theirs);
      await world.pass(MINUTE);
      const [after] = await world.payments(null);
      expect(after).toMatchObject({ id: payment.id, state: "reversed", trouble: null });
      expect(await world.money(payment)).toEqual({});
    }),
  );
});

describe("a payment the partner takes back (spec §17; T39; F10)", () => {
  async function paid(world: PaymentWorld) {
    const order = await world.order();
    await world.start(order);
    await world.pass(MINUTE);
    const payment = await world.payment(order);
    expect(payment).toMatchObject({ state: "confirmed", pays: true });
    return { order, payment, back: () => world.plays.takeBack(payment.theirs ?? "") };
  }
  it(
    "gives the buyer their money again, and ends its order",
    trial(async (world) => {
      const { order, payment, back } = await paid(world);
      await back();
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: null });
      expect(await world.money(payment)).toEqual({});
      expect(await orderAt(world, order)).toEqual({ state: "cancelled", because: "payment_taken_back" });
      expect(await price(world, order, 10_000)).toBe(false);
      expect(await end(world, order, "seller_cancelled")).toBe(false);
      expect((await world.steps(payment.id)).slice(-2)).toEqual(["heard reversed", "reversed"]);
    }),
  );
  it(
    "takes the shop's share while nothing was handed over, and ends its order, which nobody collects any more",
    trial(async (world) => {
      const { order, payment, back } = await paid(world);
      expect(await price(world, order, 10_000)).toBe(true);
      await back();
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: null });
      expect(await world.money(payment)).toEqual({});
      // Its buyer has their money again, so the shop doesn't give the product for nothing.
      const hand = world.sql.begin(async (tx) => handOver(tx, await lockOrder(tx, order), world.now()));
      expect(await hand).toBe(false);
      expect(await orderAt(world, order)).toEqual({ state: "cancelled", because: "payment_taken_back" });
      expect(await end(world, order, "not_supplied")).toBe(false);
    }),
  );
  it(
    "is recorded even if we hear of it before the payment itself",
    trial(async (world) => {
      const order = await world.order();
      await world.start(order);
      await world.plays.play("collection", (await world.payment(order)).reference, "no_message");
      world.script.answer = new PartnerUnreachable("a test that asks for nothing yet");
      await world.pass(MINUTE);
      const { reference } = await world.payment(order);
      const [theirs] = await world.sql<[{ ref: string }]>`
        SELECT provider_reference AS ref FROM app.simulated_movement WHERE reference = ${reference}`;
      await world.plays.takeBack(theirs.ref);
      await world.pass(MINUTE);
      const payment = await world.payment(order);
      expect(payment).toMatchObject({ state: "reversed", trouble: null, taken: 15_000, pays: false });
      expect(await world.money(payment)).toEqual({});
      expect(await end(world, order, "no_place")).toBe(true);
    }),
  );
});

describe("two things at once, on two connections (T24, T33; ADR-077)", () => {
  /** An order whose first payment failed, and whose second waits: each may still turn out to have been taken. */
  async function twoPayments(world: PaymentWorld) {
    const order = await world.order();
    await world.start(order);
    const first = await world.payment(order);
    const merchant = await world.merchantOf(order);
    world.record(world.movement(first, merchant, { status: "failed" }));
    await world.plays.play("collection", first.reference, "never_received");
    await world.pass(MINUTE);
    await world.start(order);
    const second = (await world.payments(order)).find(({ id }) => id !== first.id);
    if (second === undefined) throw new Error("a second payment");
    await world.plays.play("collection", second.reference, "never_received");
    world.script.answer = new PartnerUnreachable("a test");
    await world.pass(0);
    return { order, first, second, merchant };
  }
  const times = [1, 2, 3, 4, 5, 6];
  /** The worker, twice at once: one takes the job the other hasn't. */
  const together = (world: PaymentWorld) => Promise.all([world.work(), world.work(), world.work()]);

  it(
    "pressed twice, it's one payment",
    trial(async (world) => {
      for (let time = 0; time < times.length; time += 1) {
        const order = await world.order();
        const pressed = await Promise.all([1, 2, 3, 4].map(() => world.start(order)));
        expect(pressed.map(({ outcome }) => outcome).toSorted()).toEqual(["found", "found", "found", "started"]);
        expect(new Set(pressed.map(({ id }) => id)).size).toBe(1);
      }
      await world.pass(MINUTE);
    }),
  );
  it(
    "told by two messages at once, a debit is one debit",
    trial(
      async (world) => {
        for (const time of times) {
          const order = await world.order();
          await world.start(order);
          const payment = await world.payment(order);
          await world.plays.play("collection", payment.reference, "never_received");
          world.script.answer = new PartnerUnreachable("a test");
          await world.pass(0);
          const said = world.movement(payment, await world.merchantOf(order), {
            providerReference: `${payment.reference}-${String(time)}`,
          });
          await Promise.all([world.tell(said), world.tell(said), world.tell(said)]);
          await together(world);
          expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true });
        }
      },
      undefined,
      false,
    ),
  );
  it(
    "one debit nobody asked for, told by three messages at once, is one payment",
    trial(
      async (world) => {
        const said = world.movement({ reference: "AAAA-BBBB" }, "", { reference: null, merchant: null, amount: 700 });
        await Promise.all([world.tell(said), world.tell(said), world.tell(said)]);
        await together(world);
        expect(await world.payments(null)).toMatchObject([{ state: "to_verify", trouble: "not_asked", taken: 700 }]);
      },
      undefined,
      false,
    ),
  );
  it(
    "two payments of one order confirmed at once: one pays, the other goes back",
    trial(
      async (world) => {
        for (const time of times) {
          const { order, first, second, merchant } = await twoPayments(world);
          const said = (payment: { reference: string }) =>
            world.movement(payment, merchant, { providerReference: `${payment.reference}-${String(time)}` });
          await Promise.all([world.tell(said(first)), world.tell(said(second))]);
          await together(world);
          const after = await world.payments(order);
          expect(after.map(({ id, state, pays }) => [id, state, pays])).toEqual([
            [first.id, "confirmed", false],
            [second.id, "confirmed", true],
          ]);
        }
      },
      undefined,
      false,
    ),
  );
  it(
    "a payment taken back while its order gets its price: the books hold whichever comes first",
    trial(async (world) => {
      for (const priceFirst of [true, false]) {
        const order = await world.order();
        await world.start(order);
        await world.pass(MINUTE);
        const { theirs } = await world.payment(order);
        const merchant = await world.merchantOf(order);
        await world.plays.takeBack(theirs ?? "");
        const [held] = await world.sql<[{ taken: string; back: string }]>`
          SELECT (extract(epoch FROM settles_at) * 1000000)::int8::text AS taken,
                 (extract(epoch FROM taken_back_at) * 1000000)::int8::text AS back
          FROM app.simulated_movement WHERE provider_reference = ${theirs}`;
        await world.tell(
          world.movement(await world.payment(order), merchant, {
            providerReference: theirs ?? "",
            status: "reversed",
            effectiveAt: BigInt(held.taken),
            reversedAt: BigInt(held.back),
          }),
        );
        let priced: unknown;
        const acts = [async () => (priced = await price(world, order, 10_000)), () => world.work()];
        await inTurn(world, order, priceFirst ? acts : acts.toReversed());
        expect(priced).toBe(priceFirst);
        const after = await world.payment(order);
        expect(after).toMatchObject({ state: "reversed", trouble: null });
        expect(await world.money(after)).toEqual({});
      }
    }),
  );
  it(
    "confirmed while its order ends, its whole amount is owed back, whichever comes first",
    trial(
      async (world) => {
        for (const endFirst of [true, false]) {
          const { order, payment: before, say } = await asked(world);
          await world.tell(say({ providerReference: `SIM-${before.reference}` }));
          const acts = [() => end(world, order, "buyer_cancelled"), () => world.work()];
          await inTurn(world, order, endFirst ? acts : acts.toReversed());
          const payment = await world.payment(order);
          expect(payment).toMatchObject({ state: "confirmed", trouble: null, pays: !endFirst });
          expect(await world.money(payment)).toEqual({ partner_clearing: 15_000, buyer_refund_payable: 15_000 });
        }
      },
      undefined,
      false,
    ),
  );
  it(
    "asked about by its buyer while a message says it's done, it ends the same, whichever comes first",
    trial(
      async (world) => {
        for (const checkFirst of [true, false]) {
          const { order, payment, say } = await asked(world);
          world.clock.advance(20 * SECOND);
          const done = say({ providerReference: `SIM-${payment.reference}` });
          world.record(done);
          await world.tell(done);
          await world.sql`UPDATE app.job SET run_at = run_at + interval '1 hour' WHERE kind = 'payment.follow'`;
          let reply: unknown;
          const acts = [async () => (reply = await world.check(payment.id)), () => world.work()];
          await inTurn(world, order, checkFirst ? acts : acts.toReversed());
          expect(reply).toBe(checkFirst ? "answered" : "nothing_to_ask");
          expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true, asks: false });
        }
      },
      undefined,
      false,
    ),
  );
});

describe("asking the partner (T35, T41)", () => {
  it("asks less and less often, and never stops", () => {
    expect([0, 59 * SECOND, MINUTE, 9 * MINUTE, 10 * MINUTE, HOUR, 2 * HOUR, 25 * HOUR, 30 * DAY].map(gapMs)).toEqual([
      15 * SECOND,
      15 * SECOND,
      MINUTE,
      MINUTE,
      5 * MINUTE,
      5 * MINUTE,
      30 * MINUTE,
      6 * HOUR,
      6 * HOUR,
    ]);
  });
  it(
    "answers a person at most once every 15 seconds, and says when there's nothing to ask",
    trial(async (world) => {
      const order = await world.order();
      const { id } = await world.start(order);
      expect(await world.check(id)).toBe("nothing_to_ask");
      await world.pass(0);
      expect(await world.check(id)).toBe("asked_recently");
      world.clock.advance(15 * SECOND);
      expect(await world.check(id)).toBe("answered");
      expect(await world.check(id)).toBe("asked_recently");
      expect(await world.steps(id)).toEqual(["created", "sent", "answered pending", "asked", "answered pending"]);
      await world.pass(MINUTE);
      expect(await world.check(id)).toBe("nothing_to_ask");
    }),
  );
  it(
    "says it had no answer once, and goes on asking",
    trial(
      async (world) => {
        const order = await world.order();
        const { id } = await world.start(order);
        world.script.answer = new PartnerUnreachable("a test");
        await world.pass(10 * MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "pending" });
        expect(await world.steps(id)).toEqual(["created", "sent", "answered pending", "no_answer"]);
        expect(world.asked.length).toBeGreaterThan(10);
      },
      { messages: false, answers: true },
      false,
    ),
  );
});
