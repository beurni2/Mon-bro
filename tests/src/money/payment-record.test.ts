// How a payment stands by the partner's record, when what it answers is late, incomplete or another thing than what it
// said before (spec §11, §15; T1, T33 to T35, T41, T56; F04, F05, F10; docs/plans/stage-4-payments.md sections 3 and 4).
// A payment is never said to have failed while its money may have been taken, and money taken back is always heard of.
import {
  askPartner,
  PartnerReferenceReused,
  PartnerUnreachable,
  PartnerUnreadable,
  type Heard,
  type Movement,
} from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { removeOrders } from "./orders.ts";
import { asked, DAY, HOUR, inTurn, MINUTE, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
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
/** A test that speaks for the partner itself, so the simulated one's books say nothing of it. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);
const waiting = { status: "pending", effectiveAt: null } as const;

/** Does `act` while the next question is out: its answer, already drawn, comes after. */
function whileAsking(world: PaymentWorld, act: () => Promise<unknown>) {
  const lookup = world.partner.lookupCollection.bind(world.partner);
  world.partner.lookupCollection = async (reference) => {
    world.partner.lookupCollection = lookup;
    const answer = await lookup(reference);
    await act();
    return answer;
  };
}
/** The worker's jobs about messages alone: its other one has the question. */
async function applyMessages(world: PaymentWorld) {
  await world.sql`UPDATE app.job SET run_at = '2027-01-04T07:00:00Z' WHERE kind = 'partner.message' AND state = 'queued'`;
  await world.work();
}
/** Reversed as the partner tells it, now. */
const back = (world: PaymentWorld, done: Movement): Movement => ({
  ...done,
  status: "reversed",
  reversedAt: world.now().epochMicroseconds,
});

describe("an answer drawn before something else was heard", () => {
  it(
    "that it had nothing doesn't fail a payment a message has just told us to ask about",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      await world.pass(2 * MINUTE);
      world.record();
      whileAsking(world, async () => {
        await world.hint(payment);
        await applyMessages(world);
      });
      await world.pass(MINUTE);
      expect(await world.steps(payment.id)).toContain("heard");
      expect(await world.payment(order)).toMatchObject({ state: "pending" });
      world.record(say());
      await world.pass(3 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true, asks: false });
    }),
  );
  it(
    "that it was confirmed doesn't settle one a message has just told us to ask about",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const done = say();
      await world.tell(done);
      await world.work();
      await world.tell({ ...done, status: "failed" });
      world.record(done);
      whileAsking(world, async () => {
        world.record(back(world, done));
        await world.hint(payment);
        await applyMessages(world);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", asks: true });
      });
      await world.pass(3 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "reversed", asks: false });
      expect(await world.money(await world.payment(order))).toEqual({});
    }),
  );
  it(
    "that it waits, slower than another question's that it had nothing, has the record asked again",
    scripted(async (world) => {
      const order = await world.order();
      const { id } = await world.start(order);
      const merchant = await world.merchantOf(order);
      const start = world.partner.startCollection.bind(world.partner);
      const { reference } = await world.payment(order);
      const said = world.movement({ reference }, merchant, waiting);
      world.record();
      world.partner.startCollection = async () => {
        world.clock.advance(121 * SECOND);
        expect(await world.check(id)).toBe("answered");
        expect(await world.payment(order)).toMatchObject({ state: "failed", said: "not_received" });
        return { movements: [said], declined: null, raw: "slow" } satisfies Heard;
      };
      await world.pass(0);
      world.partner.startCollection = start;
      expect(await world.payment(order)).toMatchObject({ state: "failed", said: "pending", asks: true });
      world.record(said);
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      expect(await world.start(order)).toEqual({ outcome: "found", id });
    }),
  );
});

/** How the partner may say that something changed of a payment, and nothing of what. */
const HINTS: readonly (readonly [name: string, tell: (world: PaymentWorld, reference: string) => Promise<unknown>])[] =
  [
    ["a bare message", (world, reference) => world.hint({ reference })],
    [
      "a message that can't be read",
      (world, reference) => world.send({ kind: "collection", client_reference: reference, transaction: "SIM 1" }),
    ],
  ];

describe("a message that only says that something changed", () => {
  for (const [name, tell] of HINTS)
    it(
      `is remembered when the record has no trace of it: ${name}, and the payment never fails`,
      scripted(async (world) => {
        const { order, payment, say } = await asked(world);
        await world.pass(3 * MINUTE);
        await tell(world, payment.reference);
        world.record();
        await world.pass(MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "pending", asks: true });
        await world.pass(2 * MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
        await world.pass(DAY);
        expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
        expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
        world.record(say());
        await world.pass(DAY);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
      }),
    );
  it(
    "has the record asked for two minutes, so one a little behind doesn't hide a taking back",
    scripted(async (world) => {
      for (const change of [null, { reference: null }]) {
        const { order, payment, say } = await asked(world);
        const done = say({ providerReference: `SIM-${payment.reference}` });
        await world.tell(done);
        await world.work();
        const reversed = back(world, done);
        await (change === null ? world.hint(payment) : world.tell({ ...reversed, ...change }));
        world.record(done);
        await world.pass(MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, asks: true });
        world.record(reversed);
        await world.pass(2 * MINUTE);
        const after = await world.payment(order);
        expect(after).toMatchObject({ state: "reversed", trouble: null, asks: false });
        expect(await world.money(after)).toEqual({});
      }
    }),
  );
  it(
    "nor a second debit",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const done = say();
      await world.tell(done);
      await world.work();
      await world.hint(payment);
      world.record(done);
      await world.pass(MINUTE);
      world.record(done, say({ providerReference: `${done.providerReference}-B` }));
      await world.pass(MINUTE);
      expect(await world.payments(order)).toMatchObject([
        { state: "confirmed", pays: true },
        { state: "confirmed", repeats: payment.id, pays: false },
      ]);
    }),
  );
  it(
    "is still asked about when the record can't be read",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const done = say();
      await world.tell(done);
      await world.work();
      await world.hint(payment);
      world.script.answer = new PartnerUnreadable("a question", "<html>…</html>");
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, asks: true });
      world.record(back(world, done));
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "reversed", asks: false });
    }),
  );
  it(
    "however long it can't be read, one taken back stays so",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const done = say();
      world.record(done);
      await world.pass(HOUR);
      world.record(back(world, done));
      await world.hint(payment);
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "reversed", asks: false });
      await world.hint(payment);
      world.script.answer = new PartnerUnreadable("a question", "<html>…</html>");
      await world.pass(DAY + 8 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: null, asks: true });
    }),
  );
  it.each<[string, "confirmed" | "failed"]>([
    ["paid, which may have been taken back", "confirmed"],
    ["failed, which may have taken the money", "failed"],
  ])("and after a day a person looks, at one that had %s, until it can be read (T56)", (_, ended) =>
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const done = say({ status: ended, ...(ended === "failed" ? { code: "REFUSED", effectiveAt: null } : {}) });
      world.record(done);
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: ended, trouble: null, asks: false });
      // It says since that it took the money back, on a day that hasn't come: neither its message nor its record is read.
      const wrong = { ...back(world, done), reversedAt: world.now().epochMicroseconds + 172_800_000_000n };
      world.record(wrong);
      await world.tell(wrong);
      await world.pass(23 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: ended, trouble: null, asks: true });
      await world.pass(8 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree", asks: true });
      // As it was, once its record can be read again; nothing of its money had changed.
      world.record(done);
      await world.pass(DAY);
      expect(await world.payment(order)).toMatchObject({ id: payment.id, state: ended, trouble: null, asks: false });
    })(),
  );
});

describe("a record that has nothing", () => {
  it(
    "isn't believed while the message that says otherwise waits for its turn",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      await world.pass(110 * SECOND);
      world.record();
      whileAsking(world, () => world.tell(say()));
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true });
      expect(await world.steps(payment.id)).not.toContain("failed");
    }),
  );
  it(
    "is no proof after something else was heard of a failed payment, whatever late answer comes between",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      world.record();
      await world.pass(3 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "failed", said: "not_received" });
      const strange = say({ status: "unknown" });
      await world.tell(strange);
      whileAsking(world, async () => {
        await world.tell({ ...strange, code: "X-2" });
        await applyMessages(world);
      });
      await world.pass(5 * SECOND);
      expect(await world.payment(order)).toMatchObject({ state: "failed", said: "unknown", asks: true });
      await world.pass(3 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
    }),
  );
  it(
    "and that comes late, leaves what a paid payment was last said to be",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      world.record();
      whileAsking(world, async () => {
        await world.tell(say());
        await applyMessages(world);
      });
      await world.pass(20 * SECOND);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", said: "confirmed", asks: false });
    }),
  );
  it(
    "is believed two minutes after the payment was sent, by the moment we asked, and not before",
    scripted(async (world) => {
      const { order, payment } = await asked(world);
      world.record();
      await world.pass(110 * SECOND);
      expect(await world.payment(order)).toMatchObject({ state: "pending", said: "not_received" });
      // Asked before the two minutes, answered after them.
      whileAsking(world, () => {
        world.clock.advance(MINUTE);
        return Promise.resolve();
      });
      expect(await world.check(payment.id)).toBe("answered");
      expect(await world.payment(order)).toMatchObject({ state: "pending" });
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "failed", said: "not_received" });
      expect((await world.start(order)).outcome).toBe("started");
    }),
  );
  it(
    "doesn't fail a payment it had before: a person looks, nobody pays again, and it's still asked about",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      world.record(say(waiting));
      await world.pass(3 * MINUTE);
      world.record();
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      world.record(say());
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
    }),
  );
  it(
    "doesn't fail one that a message said was paid, though to another shop",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      await world.tell(say({ merchant: "another" }));
      world.record();
      await world.pass(5 * MINUTE);
      expect(await world.payment(order)).toMatchObject({
        state: "to_verify",
        trouble: "answers_disagree",
        debit: null,
      });
    }),
  );
  it(
    "was wrong once a message says the payment waits: its record is asked, and nobody pays again",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      world.record();
      await world.pass(3 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "failed" });
      world.record(say(waiting));
      await world.tell(say(waiting));
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
      // Its buyer was told it had failed, so what it took after all goes back.
      world.record(say());
      await world.pass(HOUR);
      const after = await world.payment(order);
      expect(after).toMatchObject({ state: "confirmed", trouble: null, pays: false });
      expect(await world.money(after)).toEqual({ partner_clearing: 15_000, buyer_refund_payable: 15_000 });
    }),
  );
});

describe("several movements for one instruction", () => {
  it(
    "fail it only once each one the partner ever named was refused",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const refused = say({ status: "failed" });
      const other = say({ providerReference: `${refused.providerReference}-B` });
      await world.tell({ ...other, ...waiting });
      world.record(refused);
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "pending" });
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
      world.record(refused, { ...other, status: "failed" });
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "failed", trouble: null });
      // Asked about again, it's no other failure: its history says it once.
      await world.tell({ ...other, status: "unknown" });
      await world.work();
      expect(await world.payment(order)).toMatchObject({ state: "failed", asks: true });
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "failed", asks: false });
      expect((await world.steps(payment.id)).filter((step) => step === "failed")).toHaveLength(1);
    }),
  );
  it(
    "are all this payment's, though a message then names one without our reference",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const one = say();
      await world.tell({ ...one, ...waiting });
      await world.work();
      await world.tell({ ...one, ...waiting, providerReference: `${one.providerReference}-B` });
      await world.work();
      await world.tell({ ...one, reference: null });
      await world.work();
      expect(await world.payments(null)).toEqual([]);
      expect(await world.payment(order)).toMatchObject({ state: "pending", asks: true });
    }),
  );
  it(
    "have a person look when nobody mapped the code of one, once the other paid",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const done = say();
      const strange = say({ providerReference: `${done.providerReference}-B`, status: "unknown" });
      await world.tell(done);
      await world.work();
      world.record(done, strange);
      await world.tell(strange);
      await world.work();
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", asks: true });
      await world.pass(3 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree", pays: true });
      world.record(done, { ...strange, status: "failed" });
      await world.pass(DAY);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
    }),
  );
  it(
    "both taken, each have the record's own last word",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const one = say();
      const two = say({ providerReference: `${one.providerReference}-B` });
      for (const each of [one, two]) {
        await world.tell(each);
        await world.work();
      }
      await world.hint(payment);
      await world.pass(3 * MINUTE);
      // The second is taken back while the question is out: what the answer says of either is old.
      world.record(one, two);
      whileAsking(world, async () => {
        await world.tell(back(world, two));
        await applyMessages(world);
      });
      await world.pass(MINUTE + SECOND);
      expect(await world.payments(order)).toMatchObject([
        { state: "confirmed", asks: true },
        { state: "reversed", said: "reversed" },
      ]);
      world.record(one);
      await world.pass(5 * MINUTE);
      expect(await world.payments(order)).toMatchObject([
        { state: "confirmed", said: "confirmed", asks: false },
        { state: "reversed", said: "not_received" },
      ]);
    }),
  );
  it(
    "both taken, are to be checked, each by itself, when the record no longer has it",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const one = say();
      world.record(one, say({ providerReference: `${one.providerReference}-B` }));
      await world.pass(MINUTE);
      await world.hint(payment);
      world.record(one);
      await world.pass(3 * MINUTE);
      expect(await world.payments(order)).toMatchObject([
        { state: "confirmed", trouble: null, said: "confirmed" },
        { state: "to_verify", trouble: "answers_disagree", said: "not_received" },
      ]);
    }),
  );
});

describe("how a payment stands", () => {
  it(
    "is failed once the record can be read and has nothing: an answer nobody could read told us nothing",
    scripted(async (world) => {
      const { order } = await asked(world);
      world.script.answer = new PartnerUnreadable("a question", "<html>…</html>");
      await world.pass(5 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "unknown_status" });
      world.record();
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "failed", said: "not_received", asks: false });
      expect((await world.start(order)).outcome).toBe("started");
    }),
  );
  it(
    "is to be checked while the record has nothing, once a message said that something changed",
    scripted(async (world) => {
      const { order, payment } = await asked(world);
      world.record();
      await world.hint(payment);
      for (const wait of [3 * MINUTE, DAY]) {
        await world.pass(wait);
        expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      }
      expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
    }),
  );
  it(
    "is kept once for each movement, however often the record says the same of both",
    scripted(async (world) => {
      const { payment, say } = await asked(world);
      const refused = say({ status: "failed" });
      world.record(refused, say({ ...waiting, providerReference: `${refused.providerReference}-B` }));
      await world.pass(HOUR);
      const [, , , ...answers] = await world.steps(payment.id);
      expect(answers).toEqual(["answered failed", "answered pending"]);
    }),
  );
  it(
    "goes back to waiting once the record can be read again and says it's in progress",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      world.record(say({ status: "unknown" }));
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "unknown_status" });
      world.record(say(waiting));
      await world.pass(2 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "pending", trouble: null, said: "pending" });
    }),
  );
  it(
    "is said once, however often the record says the same of two debits that can't both be right",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const done = say();
      const strange = say({ providerReference: `${done.providerReference}-B`, merchant: "another" });
      world.record(done, strange);
      // The record has a day to put right the shop of the second one (./money-elsewhere.test.ts).
      await world.pass(23 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree", pays: true });
      const events = () => world.sql<{ event: string }[]>`
        SELECT event_type AS event FROM app.outbox_event WHERE aggregate_id = ${payment.id} ORDER BY aggregate_version`;
      expect((await events()).map(({ event }) => event)).toEqual([
        "payment.started",
        "payment.confirmed",
        "payment.to_verify",
      ]);
      world.record(done);
      await world.pass(7 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
      expect(await events()).toHaveLength(4);
    }),
  );
  it(
    "of another sum, is asked about again when something new is said of it, and taken back like any other",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const done = say({ amount: 14_500 });
      world.record(done);
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "wrong_amount", taken: 14_500 });
      await world.pass(2 * DAY);
      world.record(back(world, done));
      await world.hint(payment);
      await world.pass(3 * MINUTE);
      const after = await world.payment(order);
      expect(after).toMatchObject({ state: "reversed", trouble: null, asks: false });
      expect(await world.money(after)).toEqual({});
    }),
  );
  it(
    "of another sum, is to be checked again when the record says yet another thing, and nothing posted is undone",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const done = say({ amount: 14_500 });
      await world.tell(done);
      await world.work();
      for (const change of [{ amount: 15_000 }, { status: "failed" }] as const) {
        world.record({ ...done, ...change });
        await world.tell({ ...done, ...change });
        await world.pass(3 * MINUTE);
        const after = await world.payment(order);
        expect(after).toMatchObject({ state: "to_verify", trouble: "answers_disagree", taken: 14_500, pays: false });
        expect(await world.money(after)).toEqual({ partner_clearing: 14_500, unexplained_funds: 14_500 });
        world.record(done);
        await world.pass(7 * HOUR);
        expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "wrong_amount", asks: false });
      }
    }),
  );
  it(
    "is asked about at once when something is said of it days later, and soon again if there's no answer",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const done = say();
      world.record(done);
      await world.pass(2 * DAY);
      world.script.answer = new PartnerUnreachable("an hour's outage");
      const before = world.asked.length;
      await world.hint(payment);
      await world.pass(MINUTE);
      expect(world.asked.length - before).toBeGreaterThan(3);
      world.record(back(world, done));
      await world.pass(2 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "reversed", asks: false });
    }),
  );
});

describe("what a message says", () => {
  it(
    "of a taking back is posted only for the sum, the shop and the reference we asked for",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const done = say();
      await world.tell(done);
      await world.work();
      for (const change of [{ amount: 14_000 }, { merchant: "another" }, { reference: null }, { currency: "EUR" }]) {
        await world.tell({ ...back(world, done), ...change });
        await world.work();
        const after = await world.payment(order);
        expect(after).toMatchObject({ state: "confirmed", asks: true });
        expect(await world.money(after)).toEqual({ partner_clearing: 15_000, customer_funds_pending: 15_000 });
      }
    }),
  );
  it(
    "that it was taken, once it was taken back, is an older message that arrives late",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const done = say();
      await world.tell(back(world, done));
      await world.work();
      await world.tell(done);
      await world.work();
      expect(await world.payment(order)).toMatchObject({ state: "reversed", said: "reversed" });
    }),
  );
  it(
    "under our reference is that payment's, though another one had been named the same movement",
    scripted(async (world) => {
      const [one, other] = [await asked(world), await asked(world)];
      await world.tell(one.say(waiting));
      await world.work();
      await world.tell(other.say());
      await world.work();
      expect(await world.payment(one.order)).toMatchObject({ state: "pending" });
      expect(await world.payment(other.order)).toMatchObject({ state: "confirmed", pays: true });
    }),
  );
  it(
    "that another payment has stays that one's, though the partner then names it under ours, taken back",
    scripted(async (world) => {
      const [one, other] = [await asked(world), await asked(world)];
      const done = one.say();
      await world.tell(done);
      await world.work();
      world.record(back(world, other.say({ providerReference: done.providerReference })));
      await world.pass(MINUTE);
      expect(await world.payment(one.order)).toMatchObject({ state: "confirmed", pays: true });
      expect(await world.payment(other.order)).toMatchObject({ state: "to_verify", trouble: "mismatch", debit: null });
    }),
  );
  it(
    "of a debit first told of without our reference: a person matches it, and its taking back is posted",
    scripted(async (world) => {
      for (const named of [true, false]) {
        const { order, payment, say } = await asked(world);
        const done = say({ providerReference: `SIM-${payment.reference}` });
        await world.tell({ ...done, reference: null });
        await world.work();
        const unasked = async () =>
          (await world.payments(null)).find(({ theirs }) => theirs === done.providerReference);
        expect(await unasked()).toMatchObject({ state: "to_verify", trouble: "not_asked", taken: 15_000 });
        world.record(done);
        await world.pass(MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "mismatch", debit: null });
        expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
        await world.tell({ ...back(world, done), ...(named ? {} : { reference: null }) });
        await world.work();
        expect(await unasked()).toMatchObject({ state: "reversed", trouble: null });
      }
    }),
  );
  it(
    "of a movement the partner had named for a payment is that payment's, even without our reference",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      await world.tell(say(waiting));
      await world.work();
      await world.tell(say({ reference: null }));
      await world.work();
      expect(await world.payment(order)).toMatchObject({ state: "pending", asks: true });
      expect(await world.payments(null)).toEqual([]);
      world.record(say());
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true });
    }),
  );
  it(
    "under the id of another one, with other words, is heard too",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      await world.tell(say(waiting), "evt-same");
      await world.work();
      await world.tell(say(), "evt-same");
      await world.tell(say(), "evt-same");
      await world.work();
      const payment = await world.payment(order);
      expect(payment).toMatchObject({ state: "confirmed", pays: true });
      expect((await world.steps(payment.id)).filter((step) => step.startsWith("heard"))).toEqual([
        "heard pending",
        "heard confirmed",
      ]);
    }),
  );
  it(
    "in words our tables can't hold is kept unread, and has the record asked when it names a payment",
    scripted(async (world) => {
      const { order, payment, say } = await asked(world);
      const good = {
        transaction: "SIM-1",
        code: "DONE",
        amount: 15_000,
        currency: "XOF",
        merchant: null,
        network: null,
      };
      const when = { effective_at: "2027-01-04T08:00:00Z", taken_back_at: null };
      const wrongs = [
        { transaction: "SIM 1" },
        { amount: 1_000_000_000_001 },
        { network: "\ud800" },
        { effective_at: "0000-01-01T00:00:00Z" },
      ];
      const sent: string[] = [];
      for (const wrong of wrongs)
        sent.push(await world.send({ kind: "collection", client_reference: null, ...good, ...when, ...wrong }));
      await world.work();
      expect(await world.outcomes(sent)).toEqual(wrongs.map(() => "unread"));
      await world.send({
        kind: "collection",
        client_reference: payment.reference,
        ...good,
        ...when,
        transaction: "S 1",
      });
      await world.work();
      expect(await world.payment(order)).toMatchObject({ state: "pending", asks: true });
      world.record(say());
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "of a payment we never made, that nothing moved for, is left for a person",
    scripted(async (world) => {
      const stranger = { reference: "STRA-NGER" };
      const sent = [
        await world.tell(world.movement(stranger, "another", { status: "unknown" })),
        await world.hint(stranger),
      ];
      await world.work();
      expect(await world.outcomes(sent)).toEqual(["unread", "unread"]);
      expect(await world.payments(null)).toEqual([]);
    }),
  );
  it(
    "of money nobody asked for, taken back in another currency or of another sum, takes nothing back",
    scripted(async (world) => {
      const said = world.movement({ reference: "AAAA-BBBB" }, "", { reference: null, merchant: null, amount: 700 });
      await world.tell(said);
      await world.work();
      for (const change of [{ currency: "EUR" }, { amount: 600 }]) {
        await world.tell({ ...back(world, said), ...change });
        await world.work();
        expect(await world.payments(null)).toMatchObject([{ state: "to_verify", trouble: "not_asked", taken: 700 }]);
      }
      await world.tell(back(world, said));
      await world.work();
      expect(await world.payments(null)).toMatchObject([{ state: "reversed" }]);
    }),
  );
});

describe("asking", () => {
  it(
    "is written by the clock read once the order is ours (T1)",
    scripted(async (world) => {
      const { order, payment } = await asked(world);
      world.clock.advance(MINUTE);
      const late = 30 * SECOND;
      const at = world.now().epochMicroseconds + BigInt(late) * 1000n;
      await inTurn(world, order, [() => world.check(payment.id)], () => {
        world.clock.advance(late);
      });
      const [{ asked_at }] = await world.sql<[{ asked_at: string }]>`
        SELECT (extract(epoch FROM asked_at) * 1000000)::int8::text AS asked_at FROM app.payment WHERE id = ${payment.id}`;
      expect(BigInt(asked_at)).toBe(at);
    }),
  );
  it(
    "keeps an operator's name with their question",
    scripted(async (world) => {
      const { payment, say } = await asked(world);
      world.clock.advance(MINUTE);
      world.record(say(waiting));
      const by = { operatorId: "usr_aaaaaaaaaaaaaaaaaaaaaa" };
      expect(await askPartner({ sql: world.sql, clock: world.clock }, world.partner, payment.id, by)).toBe("answered");
      const rows = await world.sql<{ kind: string; by: string | null }[]>`
        SELECT kind, by_operator AS by FROM app.payment_event WHERE payment_id = ${payment.id} ORDER BY seq DESC LIMIT 2`;
      expect(rows).toEqual([
        { kind: "answered", by: null },
        { kind: "asked", by: by.operatorId },
      ]);
    }),
  );
  it(
    "finds no answer in a reference the partner says was used for something else, and asks its record",
    scripted(async (world) => {
      const order = await world.order();
      const { id } = await world.start(order);
      const { reference } = await world.payment(order);
      const start = world.partner.startCollection.bind(world.partner);
      world.partner.startCollection = () => Promise.reject(new PartnerReferenceReused("a collection"));
      world.record(world.movement({ reference }, await world.merchantOf(order)));
      await world.pass(0);
      world.partner.startCollection = start;
      expect(await world.steps(id)).toEqual(["created", "sent", "no_answer"]);
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true });
    }),
  );
  it(
    "waits for the payment's own partner, where the worker has none, or another",
    scripted(async (world) => {
      const { order, payment } = await asked(world);
      world.clock.advance(MINUTE);
      const before = world.asked.length;
      const another = { ...world.partner, provider: "another", environment: "test" };
      for (const knows of [{}, { partner: another }, {}]) {
        await world.work(knows);
        expect(await world.late()).toEqual([]);
        world.clock.advance(10 * MINUTE);
      }
      await world.work({ partner: another });
      expect(await world.late()).toEqual(["payments 1"]);
      expect(world.asked).toHaveLength(before);
      const other = askPartner({ sql: world.sql, clock: world.clock }, another, payment.id, "buyer");
      await expect(other).rejects.toThrow(/no such payment of an order at this partner/u);
      expect(await world.payment(order)).toMatchObject({ state: "pending" });
    }),
  );
});
