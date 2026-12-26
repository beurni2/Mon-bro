// Money the partner took and we can't match, given back to whoever paid it (giveBackStudioDifference; spec §16, §17; S12;
// F13; T7, T24, T34, T35, T39 to T41, T54; docs/plans/stage-4-corrections.md section 2): when it's offered, what comes of
// it, what refuses it, and what happens at once. ./statements.test.ts has how such money is found.
import { randomUUID } from "node:crypto";
import { PartnerUnreachable, type Movement } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { send } from "../support/money-cases.ts";
import { answered, ask, buyerOf, people, readAs, refusal, someone, type Json } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import { asked, DAY, HOUR, inTurn, MINUTE, paid, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import {
  amend,
  compared,
  differencesOf,
  differenceSteps,
  nextDay,
  onlyDifference,
  today,
  turn,
} from "./statement-world.ts";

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

const trial = trialOn(sql);
/** The same, where the test speaks for the partner. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trialOn(sql)(body, undefined, false);
const DIFFERENCES = "/v1/studio/differences";
const REASON = "Personne ne connaît ce paiement.";

const difference = (world: PaymentWorld, who: string, id: string) =>
  answered(world, who, "getStudioDifference", `${DIFFERENCES}/${id}`);
/** « Rendre cet argent », of a difference read at `version`. */
const giveBack = (world: PaymentWorld, who: string, id: string, version: unknown, key: string = randomUUID()) =>
  send(world, who, `${DIFFERENCES}/${id}/returns`, { reason: REASON }, { version: Number(version), key });
/** The same, as it reads now; what it then answers. */
const given = async (world: PaymentWorld, who: string, id: string) =>
  readAs("giveBackStudioDifference", await giveBack(world, who, id, (await difference(world, who, id))["version"]));
const refused = async (world: PaymentWorld, who: string, id: string) => {
  const its = await difference(world, who, id);
  expect(its).not.toHaveProperty("give_back_xof");
  expect(await refusal(giveBack(world, who, id, its["version"]))).toEqual([409, "STATE_CONFLICT"]);
};
const journal = async (world: PaymentWorld, debit: string | null) =>
  (
    await world.sql<{ line: string }[]>`
      SELECT concat_ws(' ', kind, amount_xof) AS line FROM app.journal_entry WHERE debit_id = ${debit} ORDER BY seq`
  ).map(({ line }) => line);
const states = async (world: PaymentWorld, debit: string | null) =>
  (await world.refunds(debit ?? "")).map(({ state, amount, reason }) => [state, amount, reason]);

/** The worker comes to what the partner says next before it sends the refund. */
const messagesFirst = () => sql`UPDATE app.job SET run_at = run_at + interval '1 minute' WHERE kind = 'refund.follow'`;

/** A debit of 9 000 nobody asked for, and its difference, with someone of finance. */
async function unasked(world: PaymentWorld) {
  const theirs = await world.plays.debitUnasked(null, 9_000);
  await world.pass(MINUTE);
  const [payment] = await world.payments(null);
  if (payment === undefined) throw new Error("no payment");
  const { id } = await onlyDifference(world);
  return { theirs, payment, id, finance: await someone(world, "finance") };
}
/** A payment that took 14 000 instead of the 15 000 asked, as its message and its record say. */
async function another(world: PaymentWorld) {
  const its = await asked(world);
  world.record(its.say({ amount: 14_000 }));
  await world.tell(its.say({ amount: 14_000 }));
  await world.pass(MINUTE);
  const payment = await world.payment(its.order);
  expect(payment).toMatchObject({ state: "to_verify", trouble: "wrong_amount", taken: 14_000 });
  return { ...its, payment, id: (await onlyDifference(world)).id, finance: await someone(world, "finance") };
}

describe("money nobody asked for goes back to whoever paid it (giveBackStudioDifference; T35, T39; F13)", () => {
  it(
    "whole, by the refund its entry makes, and the difference is settled by it",
    trial(async (world) => {
      const { theirs, payment, id, finance } = await unasked(world);
      const before = await difference(world, finance, id);
      expect(before).toMatchObject({ state: "open", kind: "partner_only", give_back_xof: 9_000 });
      const after = await given(world, finance, id);
      const [refund, ...others] = await world.refunds(payment.debit ?? "");
      expect(others).toEqual([]);
      expect(after).toMatchObject({
        ...{ id, state: "settled", settled_by: "given_back", version: Number(before["version"]) + 1 },
        refund: { id: refund?.id, reference: refund?.reference },
      });
      expect(after).not.toHaveProperty("give_back_xof");
      expect((after["history"] as Json[]).slice(-2)).toMatchObject([
        { kind: "given_back", amount_xof: 9_000, by: { user_id: finance }, note: REASON },
        { kind: "settled" },
      ]);
      expect(await journal(world, payment.debit)).toEqual(["payment_unexplained 9000", "unexplained_owed_back 9000"]);
      expect(await world.payments(null)).toMatchObject([{ state: "confirmed", trouble: null, pays: false }]);
      expect((await world.steps(payment.id)).at(-1)).toBe("confirmed");

      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", 9_000, "not_asked"]]);
      expect(await world.money(payment)).toEqual({});
      // The partner had one instruction, about its own debit.
      expect(world.askedBack.filter((call) => call.startsWith("send"))).toEqual([`send ${refund?.reference ?? ""}`]);
      const sent = await world.sql`
        SELECT collection FROM app.simulated_movement WHERE reference = ${refund?.reference ?? ""}`;
      expect([...sent]).toEqual([{ collection: theirs }]);
      // Its day's statement has both, as we do: nothing more to find.
      await nextDay(world);
      expect(await compared(world, today(world, -1))).toMatchObject({ lines: 2, same: 2, theirs: 0, ours: 0 });
      expect(await onlyDifference(world)).toMatchObject({ id, settled: true, shown: null });
      const [trail] = await world.sql<{ line: string }[]>`
        SELECT concat_ws(' ', action, target_id, reason) AS line FROM app.audit_event
        WHERE actor_id = ${finance} AND action = 'difference.give_back'`;
      expect(trail).toEqual({ line: `difference.give_back ${id} ${REASON}` });
    }),
  );
  it(
    "of another sum than asked: all of it, and its order is paid again, once",
    scripted(async (world) => {
      const { order, payment, id, finance } = await another(world);
      // Its buyer can't pay again while that money is nobody's.
      expect(await world.start(order)).toEqual({ outcome: "found", id: payment.id });
      expect(await difference(world, finance, id)).toMatchObject({ kind: "amount", give_back_xof: 14_000 });
      expect(await given(world, finance, id)).toMatchObject({ state: "settled", settled_by: "given_back" });
      expect(await states(world, payment.debit)).toEqual([["due", 14_000, "amount_mismatch"]]);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: false });
      // Its record says the same again: that changes nothing.
      await world.check(payment.id);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: false });

      world.script.answer = null;
      expect(await world.start(order)).toMatchObject({ outcome: "started" });
      await world.pass(MINUTE);
      const [first, second] = await world.payments(order);
      expect([first, second]).toMatchObject([
        { id: payment.id, state: "confirmed", pays: false },
        { state: "confirmed", pays: true, taken: 15_000 },
      ]);
      expect(await states(world, second?.debit ?? null)).toEqual([]);
      // What the buyer reads of the first: money that goes back, never a place.
      const buyer = await buyerOf(world, order);
      const read = await answered(world, buyer, "getPaymentAttempt", `/v1/payment-attempts/${payment.id}`);
      expect(read).toMatchObject({ has_place: false, received_xof: 14_000, refund_owed_xof: 14_000 });
      expect(read["refunds"]).toMatchObject([{ amount_xof: 14_000 }]);
    }),
  );
  it(
    "once, whoever asks again: the same key answers the same, another is refused",
    trial(async (world) => {
      const { payment, id, finance } = await unasked(world);
      const { version } = await difference(world, finance, id);
      const key = randomUUID();
      const first = readAs("giveBackStudioDifference", await giveBack(world, finance, id, version, key));
      await world.pass(HOUR);
      const again = readAs("giveBackStudioDifference", await giveBack(world, finance, id, version, key));
      expect(again).toMatchObject({ id, state: "settled", version: first["version"] });
      const other = send(world, finance, `${DIFFERENCES}/${id}/returns`, { reason: "Autre." }, { version: 1, key });
      expect(await refusal(other)).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
      expect(await refusal(giveBack(world, finance, id, version))).toEqual([409, "VERSION_CONFLICT"]);
      await refused(world, finance, id);
      expect(await states(world, payment.debit)).toEqual([["confirmed", 9_000, "not_asked"]]);
      expect(await differenceSteps(world, id)).toEqual(["found", "given_back by an operator", "settled"]);
    }),
  );
  it(
    "by finance or administration, with the version read, on a difference that exists",
    trial(async (world) => {
      const { id, finance } = await unasked(world);
      const path = `${DIFFERENCES}/${id}/returns`;
      const support = await someone(world, "support");
      expect((await refusal(send(world, support, path, { reason: REASON }, { version: 1 })))[0]).toBe(403);
      // Neither without the version read, nor without a key.
      const bare = [
        send(world, finance, path, { reason: REASON }),
        ask(world, finance, "POST", path, { reason: REASON }, { "if-match": '"1"' }),
      ];
      for (const each of bare) expect(await refusal(each)).toEqual([422, "INVALID_REQUEST"]);
      expect(await refusal(giveBack(world, finance, "dif_none", 1))).toEqual([404, "NOT_FOUND"]);
      expect(await differencesOf(world)).toMatchObject([{ id, settled: false }]);
    }),
  );
});

describe("nothing else may go back this way (T34, T35, T39)", () => {
  it(
    "neither a payment of ours that its statement lacks, nor one it has at another sum",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const [lacks, less] = [await paid(world), await paid(world)];
      await world.plays.misstate(lacks.payment.theirs ?? "", "collection", null);
      await world.plays.misstate(less.payment.theirs ?? "", "collection", 14_000);
      await nextDay(world);
      const found = await differencesOf(world);
      expect(found.map(({ kind }) => kind).sort()).toEqual(["amount", "ours_only"]);
      for (const { id } of found) await refused(world, finance, id);
      expect(await world.refunds(lacks.payment.debit ?? "")).toEqual([]);
      expect(await world.refunds(less.payment.debit ?? "")).toEqual([]);
    }),
  );
  for (const [what, change, seen] of [
    ["at another sum than its messages", { amount: 8_000 }, { theirs: 8_000, times: 1 }],
    ["twice", { providerReference: "SIM-PAY-AGAIN" }, { theirs: 9_000 }],
  ] as const)
    it(
      `nor money its statement has ${what}`,
      trial(async (world) => {
        const { theirs, payment, id, finance } = await unasked(world);
        amend(world, today(world), (lines) => {
          const line = lines.find(({ providerReference }) => providerReference === theirs);
          if (line === undefined) throw new Error("no line of it");
          return what === "twice" ? [...lines, line] : [{ ...line, ...change }];
        });
        await nextDay(world);
        expect(await differencesOf(world)).toMatchObject([{ id, ...seen }]);
        await refused(world, finance, id);
        expect(await states(world, payment.debit)).toEqual([]);
      }),
    );
  it(
    "nor a payment of another sum whose statement has the very sum asked",
    scripted(async (world) => {
      const { say, id, finance } = await another(world);
      const line = say({ amount: 15_000 });
      amend(world, today(world), () => [
        {
          ...{ kind: "collection", direction: "in", currency: "XOF", merchant: line.merchant, amount: 15_000 },
          ...{ providerReference: line.providerReference, reference: line.reference },
          effectiveAt: line.effectiveAt ?? 0n,
        },
      ]);
      expect(await difference(world, finance, id)).toMatchObject({ give_back_xof: 14_000 });
      await nextDay(world);
      await world.pass(HOUR);
      expect(await differencesOf(world)).toMatchObject([{ id, settled: false }]);
      await refused(world, finance, id);
    }),
  );
  /** What the partner says of a debit of 9 000 that nobody asked for, for `ours` when it names a payment of ours. */
  const wordOf = (world: PaymentWorld, theirs: string, ours: Movement | null, its: Partial<Movement> = {}) => ({
    ...(ours ?? { ...world.movement({ reference: "" }, ""), reference: null, merchant: null }),
    ...{ providerReference: theirs, amount: 9_000, ...its },
    reversedAt: its.status === "reversed" ? world.now().epochMicroseconds : null,
  });
  for (const [what, over] of [
    ["failed", { status: "failed", effectiveAt: null }],
    ["was taken back in part", { status: "reversed", amount: 4_000 }],
  ] as const)
    for (const named of ["nothing", "a payment", "a paid payment"] as const)
      it(
        `nor money whose last word, which names ${named} of ours, is that it ${what}: nothing leaves, asked for before or after`,
        scripted(async (world) => {
          const { theirs, payment, id, finance } = await unasked(world);
          const oursPaid = async () => {
            const { order, payment: its } = await paid(world);
            return world.movement(its, await world.merchantOf(order));
          };
          const ours =
            named === "nothing" ? null : named === "a payment" ? (await asked(world)).say() : await oursPaid();
          const say = (its: Partial<Movement>) => world.tell(wordOf(world, theirs, ours, its));
          await say(over);
          await world.work();
          await refused(world, finance, id);
          // Said again as it was: it may go back, and the word that denies it comes before the refund leaves.
          await say({});
          await world.work();
          await given(world, finance, id);
          await say(over);
          await messagesFirst();
          await world.pass(HOUR);
          expect(await states(world, payment.debit)).toEqual([["due", 9_000, "not_asked"]]);
          expect(world.askedBack).toEqual([]);
          const [refund] = await world.refunds(payment.debit ?? "");
          const read = await answered(world, finance, "getStudioRefund", `/v1/studio/refunds/${refund?.id ?? ""}`);
          expect(read).toMatchObject({ can_resend: false });
        }),
      );
  it(
    "nor money that the record of a payment of ours says was taken back in part, until it says otherwise",
    scripted(async (world) => {
      const { theirs, id, finance } = await unasked(world);
      const { say } = await asked(world);
      world.record(wordOf(world, theirs, say(), { status: "reversed", amount: 4_000 }));
      await world.pass(10 * MINUTE);
      await refused(world, finance, id);
      world.record(wordOf(world, theirs, say()));
      await world.pass(HOUR);
      expect(await difference(world, finance, id)).toMatchObject({ give_back_xof: 9_000 });
    }),
  );
  it(
    "nor money a statement says went back in part, for whichever payment",
    scripted(async (world) => {
      const { theirs, payment, id, finance } = await unasked(world);
      const { payment: ours } = await asked(world);
      amend(world, today(world), (lines) => {
        const line = lines.find(({ providerReference }) => providerReference === theirs);
        if (line === undefined) throw new Error("no line of it");
        const back = { kind: "reversal", direction: "out", amount: 4_000, reference: ours.reference } as const;
        return [...lines, { ...line, ...back }];
      });
      expect(await difference(world, finance, id)).toMatchObject({ give_back_xof: 9_000 });
      await nextDay(world);
      expect(await differencesOf(world)).toMatchObject([
        { id, movement: "payment", settled: false },
        { movement: "taken_back", about: payment.id, theirs: 4_000, settled: false },
      ]);
      await refused(world, finance, id);
    }),
  );
  it(
    "but money of which the partner only says something nobody can read, or that it's in progress",
    scripted(async (world) => {
      const { theirs, id, finance } = await unasked(world);
      for (const status of ["unknown", "pending"] as const) {
        await world.tell(wordOf(world, theirs, null, { status, effectiveAt: null }));
        await world.work();
        expect(await difference(world, finance, id)).toMatchObject({ give_back_xof: 9_000 });
      }
    }),
  );
  it(
    "nor again, once the partner refused it and then denies the money itself (T41)",
    scripted(async (world) => {
      const { theirs, payment, id, finance } = await unasked(world);
      world.script.refund = { movements: [], declined: "NOT_ACCEPTED", raw: "a test's answer" };
      await given(world, finance, id);
      await world.pass(HOUR);
      const [refund] = await world.refunds(payment.debit ?? "");
      const path = `/v1/studio/refunds/${refund?.id ?? ""}`;
      const before = await answered(world, finance, "getStudioRefund", path);
      expect(before).toMatchObject({ trouble: "refused", can_resend: true });
      const word = { reference: null, providerReference: theirs, amount: 9_000, merchant: null } as const;
      await world.tell({ ...world.movement({ reference: "" }, ""), ...word, status: "failed", effectiveAt: null });
      await world.work();
      const after = await answered(world, finance, "getStudioRefund", path);
      expect(after).toMatchObject({ trouble: "refused", can_resend: false });
      for (const { version } of [before, after] as { version: number }[])
        expect((await refusal(send(world, finance, `${path}/relaunches`, { reason: REASON }, { version })))[0]).toBe(
          409,
        );
      expect(await world.refunds(payment.debit ?? "")).toHaveLength(1);
    }),
  );
  it(
    "nor money the partner took back since",
    trial(async (world) => {
      const { theirs, payment, id, finance } = await unasked(world);
      await world.plays.takeBack(theirs);
      await world.pass(MINUTE);
      expect(await world.payments(null)).toMatchObject([{ state: "reversed" }]);
      await refused(world, finance, id);
      expect(await world.refunds(payment.debit ?? "")).toEqual([]);
    }),
  );
  it(
    "nor money the partner took back since for a payment of ours: that settles its difference",
    scripted(async (world) => {
      const { theirs, payment, id, finance } = await unasked(world);
      const { say } = await asked(world);
      await world.tell(wordOf(world, theirs, say(), { status: "reversed" }));
      await world.work();
      expect(await world.payments(null)).toMatchObject([{ state: "reversed" }]);
      expect(await difference(world, finance, id)).toMatchObject({ state: "settled", settled_by: "partner" });
      expect(await world.refunds(payment.debit ?? "")).toEqual([]);
    }),
  );
  it(
    "nor a payment whose record says otherwise than what it took, until it agrees again",
    scripted(async (world) => {
      const { order, say, id, finance } = await another(world);
      world.record(say({ amount: 13_000 }));
      await world.pass(10 * MINUTE);
      await answered(world, finance, "reconcileStudioDifference", `${DIFFERENCES}/${id}/reconcile`, { reason: REASON });
      // It's asked once more before it's believed: nothing goes back meanwhile.
      expect(await world.payment(order)).toMatchObject({ trouble: "wrong_amount", asks: true });
      await refused(world, finance, id);
      await world.pass(10 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      await refused(world, finance, id);
      world.record(say({ amount: 14_000 }));
      await world.pass(10 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "wrong_amount" });
      const open = (await differencesOf(world)).filter(({ settled }) => !settled);
      expect(open).toMatchObject([{ theirs: 14_000 }]);
      expect(await given(world, finance, open[0]?.id ?? "")).toMatchObject({ settled_by: "given_back" });
    }),
  );
  it(
    "nor a second debit of another sum while the payment it repeats is asked about",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const second = say({ providerReference: "SIM-PAY-SECOND", amount: 14_000 });
      world.record(say(), second);
      await world.tell(say());
      await world.work();
      await world.tell(second);
      await world.pass(10 * MINUTE);
      const [first, again] = await world.payments(order);
      expect([first, again]).toMatchObject([
        { state: "confirmed", pays: true, asks: false },
        { state: "to_verify", trouble: "wrong_amount", repeats: first?.id },
      ]);
      const finance = await someone(world, "finance");
      const { id } = await onlyDifference(world);
      expect(await difference(world, finance, id)).toMatchObject({ give_back_xof: 14_000 });
      world.script.answer = new PartnerUnreachable("nothing heard");
      const asking = await answered(world, finance, "reconcileStudioDifference", `${DIFFERENCES}/${id}/reconcile`, {
        reason: REASON,
      });
      expect(asking).toMatchObject({ reply: "unreachable" });
      await refused(world, finance, id);
      world.record(say(), second);
      await world.pass(10 * MINUTE);
      await given(world, finance, id);
      expect(await states(world, again?.debit ?? null)).toEqual([["due", 14_000, "amount_mismatch"]]);
      expect((await world.payments(order))[0]).toMatchObject({ state: "confirmed", pays: true });
    }),
  );
  it(
    "nor a second debit of another sum while the statement lacks the one it repeats: the partner may have only one",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const second = say({ providerReference: "SIM-PAY-SECOND", amount: 14_000 });
      world.record(say(), second);
      await world.tell(say());
      await world.work();
      await world.tell(second);
      await world.pass(10 * MINUTE);
      const { id } = await onlyDifference(world);
      const finance = await someone(world, "finance");
      expect(await difference(world, finance, id)).toMatchObject({ give_back_xof: 14_000 });
      amend(world, today(world), () => [
        {
          ...{ kind: "collection", direction: "in", currency: "XOF", merchant: second.merchant, amount: 14_000 },
          ...{ providerReference: second.providerReference, reference: second.reference },
          effectiveAt: second.effectiveAt ?? 0n,
        },
      ]);
      await nextDay(world);
      const [first] = await world.payments(order);
      const open = (await differencesOf(world)).filter(({ settled }) => !settled);
      expect(open).toHaveLength(2);
      expect(open).toContainEqual(expect.objectContaining({ kind: "ours_only", about: first?.id }));
      await refused(world, finance, id);
    }),
  );
  it(
    "but one its buyer was told had failed, once its record agrees again: it's still nobody's until then",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const failed = say({ status: "failed", effectiveAt: null });
      world.record(failed);
      await world.tell(failed);
      await world.pass(10 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "failed" });
      for (const amount of [14_000, 13_000, 14_000]) {
        world.record(say({ amount }));
        await world.tell(say({ amount }));
        await world.pass(10 * MINUTE);
        const trouble = amount === 14_000 ? "wrong_amount" : "answers_disagree";
        expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble, taken: 14_000 });
      }
      const finance = await someone(world, "finance");
      const open = (await differencesOf(world)).find(({ settled }) => !settled);
      expect(await given(world, finance, open?.id ?? "")).toMatchObject({ settled_by: "given_back" });
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: false });
    }),
  );
  it(
    "nor a refund's difference, or a payout's",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, end } = await paid(world);
      await end("buyer_cancelled");
      await world.pass(HOUR);
      const [refund] = await world.refunds(payment.debit ?? "");
      await world.plays.misstate(refund?.theirs ?? "", "refund", null);
      await nextDay(world);
      await refused(world, finance, (await onlyDifference(world)).id);
    }),
  );
});

describe("what the partner says of that money after (T34, T35, T42)", () => {
  it(
    "taken back while its refund waits: the refund never leaves, and nobody has the money twice",
    trial(async (world) => {
      const { theirs, payment, id, finance } = await unasked(world);
      await given(world, finance, id);
      await messagesFirst();
      await world.plays.takeBack(theirs);
      await world.pass(HOUR);
      expect(await world.payments(null)).toMatchObject([{ state: "reversed" }]);
      expect((await states(world, payment.debit)).map(([state]) => state)).toEqual(["cancelled"]);
      expect(world.askedBack).toEqual([]);
      expect(await differencesOf(world)).toMatchObject([{ id, settled: true }]);
    }),
  );
  it(
    "taken back once its refund left: a case says so in Studio, of no shop",
    trial(async (world) => {
      const { theirs, payment, id, finance } = await unasked(world);
      await given(world, finance, id);
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", 9_000, "not_asked"]]);
      await world.plays.takeBack(theirs);
      await world.pass(HOUR);
      expect(await world.payments(null)).toMatchObject([{ state: "reversed", trouble: "taken_back" }]);
      const page = await answered(world, finance, "listStudioSupportCases", "/v1/studio/support-cases");
      const about = (page["items"] as Json[]).filter(({ kind }) => kind === "money_recovery");
      expect(about).toMatchObject([{ simulated: true }]);
      expect(about[0]).not.toHaveProperty("branch");
    }),
  );
  it(
    "that it won't make the refund: finance has another made, of the same money",
    trial(async (world) => {
      const { payment, id, finance } = await unasked(world);
      world.script.refund = { movements: [], declined: "NOT_ACCEPTED", raw: "turned down" };
      await given(world, finance, id);
      await world.pass(HOUR);
      const [first] = await world.refunds(payment.debit ?? "");
      expect(first).toMatchObject({ state: "exception", trouble: "refused" });
      world.script.refund = null;
      const path = `/v1/studio/refunds/${first?.id ?? ""}`;
      const { version } = await answered(world, finance, "getStudioRefund", path);
      const again = send(world, finance, `${path}/relaunches`, { reason: REASON }, { version: Number(version) });
      readAs("relaunchStudioRefund", await again);
      await world.pass(HOUR);
      expect((await states(world, payment.debit)).map(([state, amount]) => [state, amount])).toEqual([
        ["resolved_unpaid", 9_000],
        ["confirmed", 9_000],
      ]);
      // The difference still names the one it made.
      expect(await difference(world, finance, id)).toMatchObject({ refund: { id: first?.id } });
    }),
  );
  it(
    "that it paid for an order of ours after all: that payment ends without it, and its buyer pays again",
    scripted(async (world) => {
      const { order, payment: ours, say } = await asked(world);
      const theirs = await world.plays.debitUnasked(null, 15_000);
      world.record();
      await world.pass(MINUTE);
      const [strange] = await world.payments(null);
      expect(strange).toMatchObject({ theirs, trouble: "not_asked" });
      // Its record now has it under our reference: the same money can't pay twice, so a person looks.
      const late: Movement = say({ providerReference: theirs });
      world.record(late);
      await world.pass(10 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ id: ours.id, state: "to_verify", debit: null });
      const finance = await someone(world, "finance");
      const its = (await differencesOf(world)).find(({ theirs: sum }) => sum === 15_000);
      expect(await given(world, finance, its?.id ?? "")).toMatchObject({ settled_by: "given_back" });
      await world.pass(10 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "failed", debit: null, trouble: null });
      expect(await world.start(order)).toMatchObject({ outcome: "started" });
      expect((await states(world, strange?.debit ?? null)).map(([, amount]) => amount)).toEqual([15_000]);
    }),
  );
  it(
    "that a message named a payment of ours for it, which its record never said: that one ends too",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const theirs = await world.plays.debitUnasked(null, 15_000);
      world.record();
      await world.pass(MINUTE);
      const its = await onlyDifference(world);
      await world.tell(say({ providerReference: theirs }));
      // By now its record is asked every six hours alone.
      await world.pass(2 * DAY);
      expect(await world.payment(order)).toMatchObject({
        state: "to_verify",
        trouble: "answers_disagree",
        debit: null,
      });
      await given(world, await someone(world, "finance"), its.id);
      await world.pass(10 * MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "failed", debit: null });
      expect(await world.start(order)).toMatchObject({ outcome: "started" });
    }),
  );
  it(
    "that it's under a payment of ours beside its own debit, as its record alone says: that one is asked about at once",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      const theirs = await world.plays.debitUnasked(null, 15_000);
      world.record(say(), say({ providerReference: theirs }));
      await world.pass(2 * DAY);
      expect(await world.payment(order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      const its = (await differencesOf(world)).find(({ settled }) => !settled);
      await given(world, await someone(world, "finance"), its?.id ?? "");
      await world.pass(MINUTE);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true, trouble: null });
    }),
  );
  it(
    "that it never had it: the refund already asked for isn't sent twice, and a person looks",
    trial(async (world) => {
      const { theirs, payment, id, finance } = await unasked(world);
      await given(world, finance, id);
      await world.pass(HOUR);
      const day = today(world);
      amend(world, day, (lines) => lines.filter(({ providerReference }) => providerReference !== theirs));
      await nextDay(world);
      const open = (await differencesOf(world)).filter(({ settled }) => !settled);
      expect(open).toMatchObject([{ movement: "payment", kind: "ours_only", ours: 9_000 }]);
      expect(await states(world, payment.debit)).toEqual([["confirmed", 9_000, "not_asked"]]);
      expect(world.askedBack.filter((call) => call.startsWith("send"))).toHaveLength(1);
      for (const its of open) await refused(world, finance, its.id);
    }),
  );
});

describe("two at once (T24, T54, T55; ADR-077)", () => {
  /** Holds the debit, as a word about it does. */
  const debitHeld = (debit: string | null) => (tx: Parameters<Parameters<typeof sql.begin>[1]>[0]) =>
    tx`SELECT 1 FROM app.debit WHERE id = ${debit} FOR UPDATE`;
  it(
    "two people give the same money back: one refund, and the other reads it again",
    trial(async (world) => {
      const { payment, id, finance } = await unasked(world);
      const admin = await someone(world, "admin");
      const { version } = await difference(world, finance, id);
      const answers: number[] = [];
      const press = (who: string) => async () => {
        answers.push((await giveBack(world, who, id, version)).statusCode);
      };
      await inTurn(world, debitHeld(payment.debit), [press(finance), press(admin)]);
      expect(answers.sort()).toEqual([201, 409]);
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", 9_000, "not_asked"]]);
    }),
  );
  for (const first of ["the person", "the partner"] as const)
    it(
      `someone gives it back while the partner takes it back, ${first} first: the money leaves once`,
      trial(async (world) => {
        const { theirs, payment, id, finance } = await unasked(world);
        const { version } = await difference(world, finance, id);
        await world.plays.takeBack(theirs);
        const answers: number[] = [];
        const person = async () => {
          answers.push((await giveBack(world, finance, id, version)).statusCode);
        };
        // Its message is in, and the worker applies it.
        world.clock.advance(SECOND);
        await world.theirs.sendDue(
          async ({ headers, body }) =>
            (await world.post(Buffer.from(body).toString("utf8"), headers as Record<string, string>)) === 204,
          100,
        );
        const word = () => turn(world);
        await inTurn(world, debitHeld(payment.debit), first === "the person" ? [person, word] : [word, person]);
        expect(answers).toEqual([first === "the person" ? 201 : 409]);
        await world.pass(HOUR);
        expect(await world.payments(null)).toMatchObject([{ state: "reversed" }]);
        const left = await world.refunds(payment.debit ?? "");
        expect(left.filter(({ state }) => state === "confirmed" || state === "submitted")).toEqual([]);
      }),
    );
});

describe("while its refund has no answer (T39, T41)", () => {
  it(
    "it's asked about, and once it's found, it has left once",
    scripted(async (world) => {
      const { payment, id, finance } = await another(world);
      world.script.refund = new PartnerUnreachable("nothing heard");
      await given(world, finance, id);
      await world.pass(HOUR);
      const [refund, ...others] = await world.refunds(payment.debit ?? "");
      expect(others).toEqual([]);
      expect(refund).toMatchObject({ state: "submitted", amount: 14_000 });
      expect(world.askedBack.filter((call) => call.startsWith("send"))).toHaveLength(1);
      world.recordRefund(
        world.refundMovement(refund ?? { reference: "", amount: 0 }, await merchantOf(world, payment)),
      );
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", 14_000, "amount_mismatch"]]);
    }),
  );
  const merchantOf = async (world: PaymentWorld, { id }: { id: string }) => {
    const [row] = await world.sql<[{ order_id: string }]>`SELECT order_id FROM app.payment WHERE id = ${id}`;
    return world.merchantOf(row.order_id);
  };
});
