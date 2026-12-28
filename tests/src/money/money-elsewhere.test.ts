// Money the partner says it took under our reference for another shop than its order's, or for one it doesn't name, and a
// day of its own that can't be read (spec §16, §17; S09, S12; F13; T34, T35, T38, T39, T56;
// docs/plans/stage-6-money-elsewhere.md). ./give-back.test.ts has the money nobody asked for.
import { randomUUID } from "node:crypto";
import { statementOf, type Movement, type StatementLine } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { send } from "../support/money-cases.ts";
import { answered, people, readAs, someone, type Json } from "./asks.ts";
import { kinds, lineFor, readDifference } from "./correction-world.ts";
import { removeOrders } from "./orders.ts";
import { asked, DAY, HOUR, MINUTE, trialOn, type PaymentWorld } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { amend, compared, differencesOf, lookNow, nextDay, onlyDifference, today } from "./statement-world.ts";

const sql = appSql(8);
beforeAll(() => removeOrders(sql));
beforeEach(() => newBooks(sql));
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

/** The test speaks for the partner. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trialOn(sql)(body, undefined, false);
const OTHER = "mer_another";
/** The refunds of a debit: how each stands, its sum and why. */
const states = async (world: PaymentWorld, debit: string | null) =>
  (await world.refunds(debit ?? "")).map(({ state, amount, reason }) => [state, amount, reason]);
const UNMATCHED = { partner_clearing: 15_000, unexplained_funds: 15_000 };

/** Its day's statement has it, as the partner has it. */
const stated = (world: PaymentWorld, day: string, movement: Movement) => {
  amend(world, day, (lines) => [...lines, { ...lineFor(movement), direction: "in" } satisfies StatementLine]);
};
/** « Rendre cet argent », as finance does it. */
const givenBack = async (world: PaymentWorld, who: string, id: string): Promise<Json> => {
  const { version } = await readDifference(world, who, id);
  const body = { reason: "Payé à une autre boutique." };
  const written = { version: Number(version), key: randomUUID() };
  return readAs(
    "giveBackStudioDifference",
    await send(world, who, `/v1/studio/differences/${id}/returns`, body, written),
  );
};
/** A payment whose record says for a day, and an hour more, that it was taken with `over`. */
async function takenElsewhere(world: PaymentWorld, over: Partial<Movement> = { merchant: OTHER }) {
  const its = await asked(world);
  const said = its.say(over);
  world.record(said);
  await world.tell(said);
  await world.pass(HOUR);
  expect(await world.payment(its.order)).toMatchObject({ state: "to_verify", trouble: "mismatch", debit: null });
  expect(await differencesOf(world)).toEqual([]);
  await world.pass(DAY + 6 * HOUR);
  return { ...its, said, payment: await world.payment(its.order), finance: await someone(world, "finance") };
}

describe("a payment taken for another shop (F13, T34)", () => {
  it.each([
    ["it names", OTHER],
    ["it doesn't name", null],
  ])("one %s: a day later it's in our books, and goes back whole; its buyer may pay again", (_, merchant) =>
    scripted(async (world) => {
      const { order, payment, finance, said } = await takenElsewhere(world, { merchant });
      expect(payment).toMatchObject({
        state: "to_verify",
        trouble: "mismatch",
        taken: 15_000,
        pays: false,
        asks: false,
      });
      expect(await world.money(payment)).toEqual(UNMATCHED);
      expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
      const { id, ...found } = await onlyDifference(world);
      expect(found).toMatchObject({ movement: "payment", kind: "partner_only", theirs: 15_000, settled: false });
      const read = await readDifference(world, finance, id);
      expect(read).toMatchObject({ give_back_xof: 15_000 });
      expect(kinds(read)).toEqual([]);

      const shown = () => answered(world, finance, "getStudioPayment", `/v1/studio/payments/${payment.id}`);
      expect(await shown()).toMatchObject({
        ...{ for_another_shop: true, received_xof: 15_000, has_place: false, can_check: false },
        ...{ check: { trouble: "mismatch", waits_for: "operator" }, difference: { id } },
      });

      expect(await givenBack(world, finance, id)).toMatchObject({ state: "settled", settled_by: "given_back" });
      expect(await shown()).toMatchObject({ for_another_shop: true, refund_owed_xof: 15_000 });
      expect(await states(world, payment.debit)).toEqual([["due", 15_000, "not_asked"]]);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: false });
      // Its record says the same again, then our shop after all: what was settled stays.
      await world.check(payment.id);
      world.record({ ...said, merchant: await world.merchantOf(order) });
      await world.pass(MINUTE);
      await world.check(payment.id);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: false });
      expect((await differencesOf(world)).filter(({ settled }) => !settled)).toEqual([]);

      world.script.answer = null;
      expect(await world.start(order)).toMatchObject({ outcome: "started" });
      await world.pass(MINUTE);
      const [first, second] = await world.payments(order);
      expect(first).toMatchObject({ id: payment.id, pays: false });
      expect(second).toMatchObject({ state: "confirmed", pays: true, taken: 15_000 });
    })(),
  );
  it(
    "is the one we asked for once its record puts the shop right within the day",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      world.record(say({ merchant: OTHER }));
      await world.pass(20 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "mismatch", debit: null });
      world.record(say());
      await world.pass(2 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
      await world.pass(2 * DAY);
      expect(await differencesOf(world)).toEqual([]);
    }),
  );
  it(
    "isn't recorded on a message alone, whatever its record says since",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      await world.tell(say({ merchant: OTHER }));
      world.record();
      await world.pass(2 * DAY);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", debit: null });
    }),
  );
  it(
    "has its day from its record's first word of it, and not from a message's",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      await world.tell(say({ merchant: OTHER }));
      world.record(say({ status: "pending", effectiveAt: null }));
      await world.pass(30 * HOUR);
      world.record(say({ merchant: OTHER }));
      await world.pass(7 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "mismatch", debit: null });
      world.record(say());
      await world.pass(7 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
    }),
  );
  it.each<[string, Partial<Movement>]>([
    ["in another currency", { currency: "EUR" }],
    ["still under way", { status: "pending", effectiveAt: null }],
    ["refused", { status: "failed", effectiveAt: null }],
  ])("has its day again once its record said it was %s", (_, between) =>
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const elsewhere = say({ merchant: OTHER });
      world.record(elsewhere);
      await world.pass(20 * HOUR);
      const { id } = await world.payment(order);
      world.record({ ...elsewhere, ...between });
      await world.check(id);
      await world.pass(HOUR);
      world.record(elsewhere);
      await world.check(id);
      await world.pass(20 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", debit: null });
      await world.pass(11 * HOUR);
      expect(await world.payment(order)).toMatchObject({ trouble: "mismatch", taken: 15_000, pays: false });
    })(),
  );
  it(
    "keeps its day whatever its record says before it has caught up with a message",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const elsewhere = say({ merchant: OTHER });
      world.record(elsewhere);
      await world.pass(20 * HOUR);
      world.record();
      await world.hint(await world.payment(order));
      await world.pass(MINUTE);
      world.record(elsewhere);
      await world.pass(11 * HOUR);
      expect(await world.payment(order)).toMatchObject({ trouble: "mismatch", taken: 15_000, pays: false });
    }),
  );
  it(
    "leaves its place to the one we asked for, while its record has that one under way",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const elsewhere = say({ merchant: OTHER });
      const ours = { providerReference: `${elsewhere.providerReference}-B` };
      world.record(elsewhere, say({ ...ours, status: "pending", effectiveAt: null }));
      await world.pass(31 * HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", debit: null });
      world.record(elsewhere, say(ours));
      await world.pass(7 * HOUR);
      const [first, second] = await world.payments(order);
      expect(first).toMatchObject({ state: "confirmed", trouble: null, pays: true, taken: 15_000 });
      expect(second).toMatchObject({ state: "to_verify", trouble: "mismatch", pays: false, taken: 15_000 });
      expect(await world.refunds(first?.debit ?? "")).toEqual([]);
    }),
  );
  it.each([
    ["an hour", HOUR],
    ["a day and more", 31 * HOUR],
  ])("is recorded beside the one we asked for, when a message says that one was taken after %s", (_, after) =>
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const elsewhere = say({ merchant: OTHER });
      const ours = { providerReference: `${elsewhere.providerReference}-B` };
      world.record(elsewhere, say({ ...ours, status: "pending", effectiveAt: null }));
      await world.pass(after);
      world.record(elsewhere, say(ours));
      await world.tell(say(ours));
      await world.pass(DAY + 7 * HOUR);
      const [first, second] = await world.payments(order);
      expect(first).toMatchObject({ state: "confirmed", trouble: null, pays: true, taken: 15_000 });
      expect(second).toMatchObject({ state: "to_verify", trouble: "mismatch", pays: false, taken: 15_000 });
    })(),
  );
  it(
    "is recorded all the same when the one we asked for was refused",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const elsewhere = say({ merchant: OTHER });
      const refused = say({
        ...{ providerReference: `${elsewhere.providerReference}-B`, status: "failed", effectiveAt: null },
      });
      world.record(elsewhere, refused);
      await world.pass(31 * HOUR);
      expect(await world.payment(order)).toMatchObject({ trouble: "mismatch", taken: 15_000, pays: false });
    }),
  );
  it.each<[string, Partial<Movement> | null]>([
    ["refused, for our shop", { status: "failed", effectiveAt: null }],
    ["of another sum", { merchant: OTHER, amount: 14_000 }],
    ["unknown to it", null],
  ])("isn't given back while its record says since that it was %s, and is once it says the same again", (_, over) =>
    scripted(async (world) => {
      const { order, payment, said, finance } = await takenElsewhere(world);
      const { id } = await onlyDifference(world);
      if (over === null) world.record();
      else world.record({ ...said, merchant: await world.merchantOf(order), ...over });
      await world.hint(payment);
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      expect(await readDifference(world, finance, id)).not.toHaveProperty("give_back_xof");
      expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
      expect(await world.money(payment)).toEqual(UNMATCHED);

      world.record(said);
      await world.hint(payment);
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "mismatch", asks: false });
      const who = await someone(world, "finance");
      expect(await readDifference(world, who, id)).toMatchObject({ give_back_xof: 15_000 });
    })(),
  );
  it(
    "in another currency, or as another kind of movement, never is",
    scripted(async (world) => {
      for (const over of [{ currency: "EUR" }, { kind: "refund" }] as const) {
        const { order, say } = await asked(world);
        world.record(say({ providerReference: `SIM-COL-${randomUUID().slice(0, 8)}`, ...over }));
        await world.pass(2 * DAY);
        expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "mismatch", debit: null });
      }
    }),
  );
  it(
    "of more than was asked goes back too, and pays for no order",
    scripted(async (world) => {
      const { payment, finance } = await takenElsewhere(world, { merchant: OTHER, amount: 16_000 });
      expect(payment).toMatchObject({ state: "to_verify", trouble: "mismatch", taken: 16_000 });
      const { id } = await onlyDifference(world);
      const read = await readDifference(world, finance, id);
      expect(read).toMatchObject({ kind: "amount", give_back_xof: 16_000 });
      expect(kinds(read)).toEqual([]);
    }),
  );
  it(
    "is taken back by the partner like any other",
    scripted(async (world) => {
      const { order, said } = await takenElsewhere(world);
      const back = { ...said, status: "reversed", reversedAt: world.now().epochMicroseconds } as const;
      world.record(back);
      await world.tell(back);
      await world.pass(HOUR);
      const after = await world.payment(order);
      expect(after).toMatchObject({ state: "reversed", trouble: null });
      expect(await world.money(after)).toEqual({});
      expect((await differencesOf(world)).filter(({ settled }) => !settled)).toEqual([]);
    }),
  );
  it(
    "beside the one that pays: it frees the sale, and goes back alone",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const [own, other] = [say(), say({ merchant: OTHER, providerReference: "SIM-COL-ELSEWHERE" })];
      world.record(own);
      await world.tell(own);
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true });
      world.record(own, other);
      await world.tell(other);
      await world.pass(HOUR);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree", pays: true });
      await world.pass(DAY + 6 * HOUR);
      const [first, second] = await world.payments(order);
      expect(first).toMatchObject({ state: "confirmed", trouble: null, pays: true, asks: false });
      expect(second).toMatchObject({ state: "to_verify", trouble: "mismatch", taken: 15_000, repeats: first?.id });
      const finance = await someone(world, "finance");
      const { id } = await onlyDifference(world);
      await givenBack(world, finance, id);
      expect(await states(world, second?.debit ?? null)).toEqual([["due", 15_000, "not_asked"]]);
      expect(await states(world, first?.debit ?? null)).toEqual([]);
    }),
  );
  it(
    "agrees with its day's statement, before it's recorded and after; and so does what goes back",
    scripted(async (world) => {
      const its = await asked(world);
      const said = its.say({ merchant: OTHER });
      const day = today(world);
      world.record(said);
      await world.tell(said);
      stated(world, day, said);
      await nextDay(world);
      expect(await compared(world, day)).toMatchObject({ lines: 1, same: 0, theirs: 15_000, ours: 0 });
      const { id } = await onlyDifference(world);
      const finance = await someone(world, "finance");
      // Nothing to press while its record may still put it right.
      const early = await readDifference(world, finance, id);
      expect(early).not.toHaveProperty("give_back_xof");
      expect(kinds(early)).toEqual([]);
      await world.pass(DAY + 6 * HOUR);
      expect(await onlyDifference(world)).toMatchObject({ id, settled: false });
      expect(await readDifference(world, finance, id)).toMatchObject({ give_back_xof: 15_000 });

      // The partner makes its refund for the shop it had taken it for: ours names none.
      world.holdRefunds();
      await givenBack(world, finance, id);
      const { debit } = await world.payment(its.order);
      const [refund] = await world.refunds(debit ?? "");
      if (refund === undefined) throw new Error("no refund");
      const back = world.refundMovement(refund, OTHER, {});
      world.recordRefund(back);
      await world.tell(back);
      const left = today(world);
      amend(world, left, (lines) => [...lines, lineFor(back)]);
      await world.pass(HOUR);
      expect(await states(world, debit)).toEqual([["confirmed", 15_000, "not_asked"]]);
      await nextDay(world);
      await nextDay(world);
      expect((await differencesOf(world)).filter(({ settled }) => !settled)).toEqual([]);
    }),
  );
  it(
    "goes back once: its refund isn't closed while one the partner made for that other shop may be it",
    scripted(async (world) => {
      const day = today(world);
      const { payment, finance, said } = await takenElsewhere(world);
      stated(world, day, said);
      const { id } = await onlyDifference(world);
      world.recordRefund();
      await givenBack(world, finance, id);
      await world.pass(MINUTE);
      const [refund] = await world.refunds(payment.debit ?? "");
      if (refund === undefined) throw new Error("no refund");
      expect(refund).toMatchObject({ state: "submitted" });
      // Its record has nothing under our reference; its statement has as much back, for that other shop.
      const back = world.refundMovement(refund, OTHER, { reference: null });
      amend(world, today(world), (lines) => [...lines, lineFor(back)]);
      await nextDay(world);
      await world.pass(4 * DAY);
      const [stray, ...others] = (await differencesOf(world)).filter(({ settled }) => !settled);
      expect([stray, others]).toMatchObject([{ movement: "refund", kind: "partner_only" }, []]);
      expect(await states(world, payment.debit)).toEqual([["submitted", 15_000, "not_asked"]]);
      const who = await someone(world, "finance");
      const read = await answered(world, who, "getStudioRefund", `/v1/studio/refunds/${refund.id}`);
      expect(read).toMatchObject({ next_sending: "none", difference: { id: stray?.id } });
    }),
  );
});

describe("a day of the partner's that can't be read (S12, T56)", () => {
  const listed = (world: PaymentWorld, who: string) =>
    answered(world, who, "listStudioStatements", "/v1/studio/statements");
  it.each<[string, string, (line: StatementLine) => Partial<StatementLine>, number]>([
    [
      "a line is dated another day",
      "another_day",
      ({ effectiveAt }) => ({ effectiveAt: effectiveAt - 86_400_000_000n }),
      0,
    ],
    ["a line isn't in francs", "lines", () => ({ currency: "EUR" }), 0],
    ["its lines don't make its closing balance", "sums", () => ({}), 1],
  ])("says why when %s, until one comes that can", (_, why, change, more) =>
    trialOn(sql)(
      async (world) => {
        const finance = await someone(world, "finance");
        await world.plays.debitUnasked(null, 9_000);
        await world.pass(MINUTE);
        const day = today(world);
        world.script.statement = (its) =>
          its === null
            ? null
            : statementOf({
                ...its,
                closing: its.closing + more,
                lines: its.lines.map((line) => ({ ...line, ...change(line) })),
                raw: "PLANTED",
              });
        await nextDay(world);
        const page = await listed(world, finance);
        expect(page).toMatchObject({ items: [], missing_days: [day], unread_days: [{ day, why }] });
        expect(JSON.stringify(page)).not.toContain("PLANTED");
        const kept = await sql<{ raw: string }[]>`SELECT convert_from(raw, 'UTF8') AS raw FROM app.unread_statement`;
        expect(kept).toEqual([{ raw: "PLANTED" }]);
        world.script.statement = null;
        await lookNow(world);
        const after = await listed(world, finance);
        expect(after).toMatchObject({ missing_days: [], items: [{ day }] });
        expect(after).not.toHaveProperty("unread_days");
      },
      undefined,
      false,
    )(),
  );
});
