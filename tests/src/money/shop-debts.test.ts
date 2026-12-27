// What a shop owes once a decision gave back a sale it had been paid for: the refund that waits for that money, how the
// partner's word alone brings it back, and a payment taken back meanwhile (spec §15 to §17; T24, T34, T38 to T41, T43,
// T55; F10, F14; FQ126, FQ128; ADR-077; docs/plans/stage-4-paid-decisions.md sections 2 to 4). After each test our books
// add up, no refund left before its shop's money was back, and unless the test speaks for the partner, they're the
// simulated partner's too (./payment-world.ts, ./orders.ts). ../support/paid-decisions.test.ts has the case.
import { randomUUID } from "node:crypto";
import { ensureStatements, keepMessage, type Movement } from "@monbro/api/testing";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { casesPath, send, shopsCase } from "../support/money-cases.ts";
import { answeredCase, debtOf, givenBack, owing, paidOut } from "../support/paid-cases.ts";
import { ask, people, readAs, refusal, someone } from "./asks.ts";
import { entriesOf, removeOrders } from "./orders.ts";
import { DAY, HOUR, inTurn, MINUTE, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { differencesOf } from "./statement-world.ts";

const sql = appSql(10);
beforeEach(() => newBooks(sql));
// The payouts' preparation reads every shop, and each test starts its clock again.
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const trial = trialOn(sql);
/** The partner says only what the test does. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);

type Owing = Awaited<ReturnType<typeof owing>>;
const WAITS = { amount: 15_000, reason: "dispute", state: "due", trouble: null, sends: true } as const;
/** The jobs that would send or ask about something. */
const jobsOf = async (world: PaymentWorld, id: string) => {
  const rows = await world.sql<{ kind: string }[]>`
    SELECT kind FROM app.job WHERE subject_id = ${id} AND state IN ('queued', 'running') ORDER BY kind`;
  return rows.map(({ kind }) => kind);
};
/** The movement the partner holds for some of the shop's money, but for what a test changes. */
const repayment = (
  world: PaymentWorld,
  { debt, shop }: Pick<Owing, "debt" | "shop">,
  over: Partial<Movement> = {},
): Movement => ({
  ...world.movement(debt, shop.merchant),
  kind: "repayment",
  providerReference: `SIM-RBT-${debt.reference}`,
  ...over,
});
/** What the partner says of a movement it undoes now. */
const undone = (world: PaymentWorld) =>
  ({ status: "reversed", code: "TAKEN_BACK", reversedAt: world.now().epochMicroseconds }) as const;
/** Told by the partner now; what came of it. */
const tell = async (world: PaymentWorld, movement: Movement) => {
  const id = await world.tell(movement);
  await world.work();
  return (await world.outcomes([id]))[0];
};
/** Its case, in Studio's words. */
const follows = async (world: PaymentWorld, { debt }: Pick<Owing, "debt">) => {
  const [row] = await world.sql<[{ state: string }]>`SELECT state FROM app.support_case WHERE id = ${debt.follows}`;
  return row.state;
};
const relook = (world: PaymentWorld, who: string, path: string) =>
  ask(world, who, "POST", `${path}/reconcile`, { reason: "Pour voir." });
/** « Relancer le remboursement », as it reads now. */
async function relaunch(world: PaymentWorld, who: string, id: string) {
  const { version } = await studioRefund(world, who, id);
  const headers = { "if-match": `"${String(version)}"`, "idempotency-key": randomUUID() };
  return ask(world, who, "POST", `/v1/studio/refunds/${id}/relaunches`, { reason: "Relancé." }, headers);
}
const studioRefund = async (world: PaymentWorld, who: string, id: string) =>
  readAs("getStudioRefund", await ask(world, who, "GET", `/v1/studio/refunds/${id}`));

describe("what a shop owes, and the refund that waits for it (T34, T38, T40; FQ128)", () => {
  it(
    "never leaves, whoever asks and however long, until the last franc is back; then it leaves by itself",
    trial(async (world) => {
      const its = await owing(world);
      const { buyer, debt, payment, refund, repay } = its;
      expect(debt).toMatchObject({ owed: 15_000, back: 0, over: false });
      const waits = await refund();
      expect(waits).toMatchObject(WAITS);
      expect(await jobsOf(world, waits.id)).toEqual([]);
      const calls = world.askedBack.length;
      await world.pass(3 * DAY);
      const finance = await someone(world, "finance");
      const path = `/v1/studio/refunds/${waits.id}`;
      const read = await studioRefund(world, finance, waits.id);
      expect(read).toMatchObject({ state: "due", awaiting_recovery: true, late: false });
      // « Vérifier » finds nothing to ask, and « Relancer » nothing to make again.
      expect(readAs("reconcileStudioRefund", await relook(world, finance, path))).toMatchObject({
        ...{ reply: "nothing_to_ask", refund: { state: "due", can_check: false, can_resend: false } },
      });
      expect(await refusal(relaunch(world, finance, waits.id))).toEqual([409, "STATE_CONFLICT"]);
      await repay(14_999);
      await world.pass(DAY);
      expect(await refund()).toMatchObject(WAITS);
      expect(await debtOf(world, payment.debit)).toMatchObject({ back: 14_999, over: false });
      expect(world.askedBack).toHaveLength(calls);
      expect(await follows(world, its)).toBe("open");

      await repay(1);
      expect(await debtOf(world, payment.debit)).toMatchObject({ back: 15_000, over: true });
      expect(await follows(world, its)).toBe("resolved");
      await world.pass(MINUTE);
      expect(await refund()).toMatchObject({ id: waits.id, state: "confirmed", amount: 15_000 });
      expect((await sql.begin((tx) => entriesOf(tx, payment.debit ?? ""))).slice(-4)).toEqual([
        { kind: "payout_confirmed", debit: { merchant_eligible: 15_000 }, credit: { partner_clearing: 15_000 } },
        {
          ...{ kind: "paid_share_owed_back", debit: { merchant_receivable: 15_000 } },
          credit: { buyer_refund_payable: 15_000 },
        },
        { kind: "debt_returned", debit: { partner_clearing: 1 }, credit: { merchant_receivable: 1 } },
        { kind: "refund_confirmed", debit: { buyer_refund_payable: 15_000 }, credit: { partner_clearing: 15_000 } },
      ]);
      expect(await world.money(payment)).toEqual({});
      // Its buyer reads that they were paid back; nothing more is asked of the partner.
      const page = readAs("getPaymentAttempt", await ask(world, buyer, "GET", `/v1/payment-attempts/${payment.id}`));
      expect(page).toMatchObject({ refunds: [{ state: "confirmed", amount_xof: 15_000 }] });
    }),
  );
  it(
    "is late 24 hours after the money came back, and not before (T55; FQ126)",
    trial(async (world) => {
      const its = await owing(world);
      const finance = await someone(world, "finance");
      const { id } = await its.refund();
      const read = async () => studioRefund(world, finance, id);
      world.holdRefunds();
      await world.pass(5 * DAY);
      expect(await read()).toMatchObject({ state: "due", awaiting_recovery: true, late: false });
      expect(await read()).not.toHaveProperty("check");
      await its.repay(15_000);
      await world.pass(DAY - SECOND);
      expect(await read()).toMatchObject({ awaiting_recovery: false, late: false });
      world.clock.advance(2 * SECOND);
      expect(await read()).toMatchObject({ state: "to_verify", late: true });
      world.script.refund = null;
      await world.pass(DAY);
      expect(await read()).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "is what the shop was paid, the partner's difference on the price apart",
    trial(async (world) => {
      const its = await owing(world, 10_000);
      expect(its.debt).toMatchObject({ owed: 10_000 });
      expect(
        (await world.refunds(its.payment.debit ?? "")).map(({ reason, amount, state }) => [reason, amount, state]),
      ).toEqual([
        ["price_difference", 5_000, "confirmed"],
        ["dispute", 10_000, "due"],
      ]);
      await its.repay(10_000);
      await world.pass(MINUTE);
      expect(await its.refund()).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "leaves again at once when the partner refused it: its shop's money is there (T41)",
    scripted(async (world) => {
      const its = await owing(world);
      world.holdRefunds();
      await its.repay(15_000);
      const first = await its.refund();
      const failed = world.refundMovement(first, its.shop.merchant, {
        ...{ status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null },
      });
      world.recordRefund(failed);
      await world.pass(HOUR);
      expect(await its.refund()).toMatchObject({ state: "exception", trouble: "refused" });
      const finance = await someone(world, "finance");
      const again = await relaunch(world, finance, first.id);
      expect([again.statusCode, again.body]).toEqual([201, again.body]);
      const second = await its.refund();
      expect(second).toMatchObject({ ...WAITS, replaces: first.id });
      const [row] = await world.sql<
        [{ waits: string }]
      >`SELECT waits_for AS waits FROM app.refund WHERE id = ${second.id}`;
      expect(row.waits).toBe(its.debt.id);
      world.recordRefund(world.refundMovement(second, its.shop.merchant));
      await world.pass(MINUTE);
      expect(await its.refund()).toMatchObject({ id: second.id, state: "confirmed" });
    }),
  );
});

describe("the partner's word that some of it came back (T34, T43)", () => {
  it(
    "counts once, however often it's told, and in as many parts as the shop wants",
    scripted(async (world) => {
      const its = await owing(world);
      const back = async () => (await debtOf(world, its.payment.debit)).back;
      const first = repayment(world, its, { amount: 4_000 });
      expect(await tell(world, { ...first, status: "pending", code: "IN_PROGRESS", effectiveAt: null })).toBe(
        "applied",
      );
      expect(await back()).toBe(0);
      for (let times = 0; times < 3; times += 1) expect(await tell(world, first)).toBe("applied");
      expect(await back()).toBe(4_000);
      // Said while it was on its way, and heard after.
      const pending = { status: "pending", code: "IN_PROGRESS", effectiveAt: null } as const;
      expect(await tell(world, { ...first, ...pending })).toBe("applied");
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 4_000, left: 11_000 });
      // A failed one moved nothing, whatever it says next of another.
      const failed = { status: "failed", code: "REFUSED", effectiveAt: null, amount: 11_000 } as const;
      expect(await tell(world, repayment(world, its, { ...failed, providerReference: "SIM-RBT-2" }))).toBe("applied");
      expect(await back()).toBe(4_000);
      expect(await tell(world, repayment(world, its, { amount: 11_000, providerReference: "SIM-RBT-3" }))).toBe(
        "applied",
      );
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 15_000, over: true });
      expect(await tell(world, first)).toBe("applied");
      expect(await back()).toBe(15_000);
    }),
  );
  it.each<[string, Partial<Movement>]>([
    ["more than the shop owes", { amount: 15_001 }],
    ["another shop's money", { merchant: "mer_another" }],
    ["another currency", { currency: "EUR" }],
    ["a debt nobody here knows", { reference: "K4M7-ZZZZ" }],
    ["no reference at all", { reference: null }],
    ["a code nobody mapped", { status: "unknown", code: "X-1" }],
    ["money taken back before we heard of it", { status: "reversed", code: "TAKEN_BACK", reversedAt: 1n }],
  ])("is kept for a person, and moves nothing, when it's %s", (_, over) =>
    scripted(async (world) => {
      const its = await owing(world);
      const moment = world.now().epochMicroseconds;
      const said = over.reversedAt === undefined ? over : { ...over, reversedAt: moment };
      expect(await tell(world, repayment(world, its, said))).toBe("unread");
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 0, over: false });
      expect(await its.refund()).toMatchObject(WAITS);
      expect(await follows(world, its)).toBe("open");
      // The right one counts after it.
      expect(await tell(world, repayment(world, its, { providerReference: "SIM-RBT-RIGHT" }))).toBe("applied");
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ over: true });
    })(),
  );
  it(
    "is kept for a person, and moves nothing, when it's told where another of its environments is (T44)",
    scripted(async (world) => {
      const its = await owing(world);
      const event = `evt-${randomUUID()}`;
      const elsewhere = { provider: "simulated", environment: "sandbox", simulated: true };
      await world.sql.begin(async (tx) => {
        const told = { id: event, movement: repayment(world, its), about: null, raw: "{}" };
        await keepMessage(tx, elsewhere, told, Buffer.from("{}"), await world.clock.sample(tx));
      });
      await world.work();
      expect(await world.outcomes([event])).toEqual(["unread"]);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 0, left: 15_000 });
    }),
  );
  it(
    "is kept for a person too once it was counted, when it changes its mind, or brings more to a debt that's over",
    scripted(async (world) => {
      const its = await owing(world);
      const whole = repayment(world, its);
      expect(await tell(world, whole)).toBe("applied");
      const moment = world.now().epochMicroseconds;
      for (const over of [
        { status: "reversed", code: "TAKEN_BACK", reversedAt: moment },
        { status: "failed", code: "REFUSED", effectiveAt: null },
        { amount: 14_000 },
        { currency: "EUR" },
        { providerReference: "SIM-RBT-MORE", amount: 1 },
      ] as const)
        expect(await tell(world, { ...whole, ...over }), JSON.stringify(Object.keys(over))).toBe("unread");
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 15_000, over: true });
    }),
  );
  it(
    "counts for the debt it names, when a shop owes for two sales",
    trial(async (world) => {
      const one = await owing(world);
      const other = await owing(world, 10_000);
      await one.repay(15_000);
      expect(await debtOf(world, one.payment.debit)).toMatchObject({ over: true });
      expect(await debtOf(world, other.payment.debit)).toMatchObject({ back: 0, over: false });
      await world.pass(DAY);
      expect(await one.refund()).toMatchObject({ state: "confirmed" });
      expect(await other.refund()).toMatchObject({ state: "due" });
    }),
  );
});

describe("a code nobody mapped, about the shop's money (T34)", () => {
  const doubt = { status: "unknown", code: "X-1", effectiveAt: null } as const;
  it(
    "is a doubt that the partner's next word settles: confirmed, it counts",
    scripted(async (world) => {
      const its = await owing(world);
      const whole = repayment(world, its);
      expect(await tell(world, { ...whole, ...doubt })).toBe("unread");
      expect(await its.refund()).toMatchObject(WAITS);
      world.clock.advance(SECOND);
      expect(await tell(world, whole)).toBe("applied");
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 15_000, left: 0, over: true });
      expect(await its.refund()).toMatchObject({ state: "submitted" });
      expect(await follows(world, its)).toBe("resolved");
    }),
  );
  it(
    "holds what it says of when it was counted, whatever is told again: a person settles it",
    scripted(async (world) => {
      const its = await owing(world);
      const part = repayment(world, its, { amount: 4_000 });
      expect(await tell(world, part)).toBe("applied");
      for (const word of [doubt, {}]) {
        world.clock.advance(SECOND);
        expect(await tell(world, { ...part, ...word })).toBe("unread");
        expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 4_000, left: 15_000 });
      }
      expect(await its.refund()).toMatchObject(WAITS);
    }),
  );
});

describe("a return the partner then says otherwise of (T34, T39; F14; FQ128)", () => {
  const REST = { amount: 11_000, providerReference: "SIM-RBT-REST" };
  /** An hour later: the refund still waits, and nobody asked the partner for it. */
  const stillWaits = async (world: PaymentWorld, its: Owing) => {
    const calls = world.askedBack.length;
    await world.pass(HOUR);
    const refund = await its.refund();
    expect(refund).toMatchObject(WAITS);
    expect(world.askedBack).toHaveLength(calls);
    const finance = await someone(world, "finance");
    expect(await studioRefund(world, finance, refund.id)).toMatchObject({ awaiting_recovery: true, late: false });
    expect(await follows(world, its)).toBe("open");
  };
  it.each<[string, (world: PaymentWorld) => Partial<Movement>]>([
    ["taken back", undone],
    ["refused", () => ({ status: "failed", code: "REFUSED", effectiveAt: null })],
    ["of another sum", () => ({ amount: 3_000 })],
    ["for another debt", () => ({ reference: "K4M7-ZZZZ" })],
    ["for no debt at all", () => ({ reference: null })],
    ["another shop's", () => ({ merchant: "mer_another" })],
    ["in another currency", () => ({ currency: "EUR" })],
  ])("isn't back any more once it's %s: the refund waits for it, though the rest came", (_, over) =>
    scripted(async (world) => {
      const its = await owing(world);
      const part = repayment(world, its, { amount: 4_000 });
      expect(await tell(world, part)).toBe("applied");
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 4_000, left: 11_000 });
      expect(await tell(world, { ...part, ...over(world) })).toBe("unread");
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 4_000, left: 15_000 });
      // The same said again changes nothing: a person settles it. Nor does the whole sum, more than was never counted.
      expect(await tell(world, part)).toBe("unread");
      expect(await tell(world, repayment(world, its, { providerReference: "SIM-RBT-WHOLE" }))).toBe("unread");
      expect(await tell(world, repayment(world, its, REST))).toBe("applied");
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 15_000, left: 4_000 });
      await stillWaits(world, its);
    })(),
  );
  it(
    "holds the refund from the moment its message is here, before anything reads it",
    scripted(async (world) => {
      const its = await owing(world);
      const part = repayment(world, its, { amount: 4_000 });
      await tell(world, part);
      const event = await world.tell({ ...part, ...undone(world) });
      await world.sql`
        UPDATE app.job SET run_at = run_at + interval '1 day' WHERE subject_id IN (
          SELECT id FROM app.partner_message WHERE event_id = ${event})`;
      await tell(world, repayment(world, its, REST));
      await stillWaits(world, its);
      expect(await world.outcomes([event])).toEqual([null]);
    }),
  );
  it.each<[string, (world: PaymentWorld) => Partial<Movement>]>([
    ["taken back", undone],
    ["refused", () => ({ status: "failed", code: "REFUSED", effectiveAt: null })],
  ])("is never counted when we hear that it was %s before we hear of it", (_, over) =>
    scripted(async (world) => {
      const its = await owing(world);
      const whole = repayment(world, its);
      await tell(world, { ...whole, ...over(world) });
      world.clock.advance(SECOND);
      expect(await tell(world, whole)).toBe("unread");
      // Both here before either is read, the older first.
      const other = repayment(world, its, { providerReference: "SIM-RBT-2" });
      const [first] = [await world.tell(other), await world.tell({ ...other, ...over(world) })];
      await world.work();
      expect(await world.outcomes([first])).toEqual(["unread"]);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 0, left: 15_000 });
      await stillWaits(world, its);
      // The right one counts after them.
      expect(await tell(world, repayment(world, its, { providerReference: "SIM-RBT-RIGHT" }))).toBe("applied");
      expect(await its.refund()).toMatchObject({ state: "submitted" });
    })(),
  );
  it(
    "once the refund left: the shop owes again, and one the partner refused isn't made again before that money is back",
    scripted(async (world) => {
      const its = await owing(world);
      world.holdRefunds();
      const whole = repayment(world, its);
      await tell(world, whole);
      const first = await its.refund();
      expect(first).toMatchObject({ state: "submitted" });
      expect(await follows(world, its)).toBe("resolved");
      await tell(world, { ...whole, ...undone(world) });
      const finance = await someone(world, "finance");
      expect(await studioRefund(world, finance, first.id)).toMatchObject({
        ...{ state: "in_progress", awaiting_recovery: false, late: false },
      });
      const money = readAs(
        "getBranchFinances",
        await ask(world, its.owner, "GET", `/v1/branches/${its.shop.branch}/finances`),
      );
      expect(money["to_return_xof"]).toBe(15_000);
      // Its case ended when the money was back: nobody would read what the shop writes there now (slice 9).
      expect(await shopsCase(world, its.owner, its.shop, its.side)).toMatchObject({
        ...{ state: "resolved", can_add: false, debt: { owed_xof: 15_000 } },
      });
      const words = `${casesPath(its.shop)}/${its.side}/messages`;
      expect(await refusal(send(world, its.owner, words, { text: "Je l'ai rendu." }))).toEqual([409, "STATE_CONFLICT"]);
      expect((money["debts"] as object[])[0]).toEqual({
        ...{ reference: its.debt.reference, owed_xof: 15_000, left_xof: 15_000 },
        sale_reference: expect.any(String) as string,
      });
      // The partner refuses it.
      const refused = { status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null } as const;
      world.recordRefund(world.refundMovement(first, its.shop.merchant, refused));
      await world.pass(HOUR);
      expect(await its.refund()).toMatchObject({ state: "exception", trouble: "refused" });
      expect(await studioRefund(world, finance, first.id)).toMatchObject({ state: "to_verify", can_resend: false });
      expect(await refusal(relaunch(world, finance, first.id))).toEqual([409, "STATE_CONFLICT"]);
    }),
  );
  it(
    "once the refund was sent, and never reached the partner: it waits again before it's sent again",
    scripted(async (world) => {
      const its = await owing(world);
      world.holdRefunds();
      const whole = repayment(world, its);
      await tell(world, whole);
      expect(await its.refund()).toMatchObject({ state: "submitted", sends: false });
      await tell(world, { ...whole, ...undone(world) });
      const { id, reference } = await its.refund();
      const finance = await someone(world, "finance");
      const going = { state: "in_progress", awaiting_recovery: false };
      expect(await studioRefund(world, finance, id)).toMatchObject(going);
      // Its record holds nothing under this reference.
      world.recordRefund();
      const waits = { state: "due", awaiting_recovery: true, late: false, next_sending: "kept" };
      // However long that takes, it's neither late nor sent again.
      for (const passed of [MINUTE, HOUR, 30 * HOUR]) {
        await world.pass(passed);
        const read = await studioRefund(world, finance, id);
        expect(read).toMatchObject(waits);
        expect(read).not.toHaveProperty("sent_at");
        expect(await its.refund()).toMatchObject({ state: "submitted", sends: false });
      }
      expect(world.askedBack.filter((asked) => asked === `send ${reference}`)).toHaveLength(1);
    }),
  );
  it(
    "once the refund arrived, changes nothing of it",
    scripted(async (world) => {
      const its = await owing(world);
      world.holdRefunds();
      const whole = repayment(world, its);
      await tell(world, whole);
      const first = await its.refund();
      await tell(world, { ...whole, ...undone(world) });
      world.recordRefund(world.refundMovement(first, its.shop.merchant));
      await world.pass(HOUR);
      expect(await its.refund()).toMatchObject({ id: first.id, state: "confirmed" });
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 15_000, left: 15_000 });
    }),
  );
});

describe("with a payment the partner took back (spec §17; T39; F10)", () => {
  const takeBack = async (world: PaymentWorld, { payment }: Pick<Owing, "payment">) => {
    await world.plays.takeBack(payment.theirs ?? "");
    await world.pass(MINUTE);
  };
  it(
    "before the decision: the shop owes what it was paid, and its buyer, who has their money, is owed nothing",
    trial(async (world) => {
      const sale = await paidOut(world);
      const its = { ...sale, ...(await answeredCase(world, sale)) };
      await takeBack(world, sale);
      expect(await world.money(sale.payment)).toEqual({ partner_clearing: -15_000, reversals_to_allocate: 15_000 });
      await givenBack(world, its);
      const debt = await debtOf(world, sale.payment.debit);
      expect(debt).toMatchObject({ owed: 15_000, over: false });
      expect(await world.refunds(sale.payment.debit ?? "")).toEqual([]);
      expect(await world.money(sale.payment)).toEqual({ partner_clearing: -15_000, merchant_receivable: 15_000 });
      await world.plays.repay(debt.reference, sale.shop.merchant, 15_000);
      await world.pass(MINUTE);
      expect(await debtOf(world, sale.payment.debit)).toMatchObject({ over: true });
      expect(await world.money(sale.payment)).toEqual({});
      expect(await follows(world, { debt })).toBe("resolved");
    }),
  );
  it(
    "while the refund waits: it never leaves, and the shop's money covers what the partner took",
    trial(async (world) => {
      const its = await owing(world);
      await takeBack(world, its);
      expect(await its.refund()).toMatchObject({ state: "cancelled", sends: false });
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ owed: 15_000, back: 0, over: false });
      const calls = world.askedBack.length;
      await its.repay(15_000);
      await world.pass(DAY);
      expect(world.askedBack).toHaveLength(calls);
      expect(await world.money(its.payment)).toEqual({});
      expect(await follows(world, its)).toBe("resolved");
    }),
  );
  it(
    "while a refund the partner never had waits again: it waits for nothing any more, and is cancelled, never sent again",
    scripted(async (world) => {
      const its = await owing(world);
      world.holdRefunds();
      const whole = repayment(world, its);
      await tell(world, whole);
      await tell(world, { ...whole, ...undone(world) });
      world.recordRefund();
      await world.pass(MINUTE);
      const { id, reference } = await its.refund();
      const finance = await someone(world, "finance");
      expect(await studioRefund(world, finance, id)).toMatchObject({ state: "due", awaiting_recovery: true });
      await takeBack(world, its);
      expect(await its.refund()).toMatchObject({ state: "submitted" });
      expect(await studioRefund(world, finance, id)).toMatchObject({ state: "in_progress", awaiting_recovery: false });
      await ensureStatements(world);
      await world.pass(3 * DAY);
      expect(await its.refund()).toMatchObject({ state: "cancelled", trouble: null });
      expect(world.askedBack.filter((asked) => asked === `send ${reference}`)).toHaveLength(1);
      // The buyer is owed nothing, and nobody has to bear what the partner took: the shop does. Whether its return is
      // there is for its own difference.
      expect(await world.money(its.payment)).toEqual({});
      expect(await differencesOf(world)).toMatchObject([{ movement: "shop_return", settled: false }]);
    }),
  );
  it(
    "once the refund arrived: what's missing is nobody's yet, and the shop owes no more",
    trial(async (world) => {
      const its = await owing(world);
      await its.repay(15_000);
      await world.pass(MINUTE);
      await takeBack(world, its);
      expect(await world.money(its.payment)).toEqual({ partner_clearing: -15_000, reversals_to_allocate: 15_000 });
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ over: true });
      expect(await follows(world, its)).toBe("resolved");
    }),
  );
});

describe("two things at once (T24, T34; F14)", () => {
  it(
    "two returns, together more than is owed: one counts, and the other is kept for a person",
    scripted(async (world) => {
      const its = await owing(world);
      const ids = [];
      for (const nth of ["1", "2"])
        ids.push(await world.tell(repayment(world, its, { amount: 10_000, providerReference: `SIM-RBT-${nth}` })));
      await inTurn(world, its.order, [() => world.work(), () => world.work()]);
      expect((await world.outcomes(ids)).toSorted()).toEqual(["applied", "unread"]);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 10_000, over: false });
    }),
  );
  it(
    "one return told on two connections: it counts once",
    scripted(async (world) => {
      const its = await owing(world);
      const back = repayment(world, its, { amount: 10_000 });
      const ids = [await world.tell(back), await world.tell(back)];
      await inTurn(world, its.order, [() => world.work(), () => world.work()]);
      expect(await world.outcomes(ids)).toEqual(["applied", "applied"]);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 10_000, left: 5_000 });
    }),
  );
  it.each(["return", "taking back"])("a return and the payment's taking back, the %s first", (first) =>
    scripted(async (world) => {
      const its = await owing(world);
      const back = repayment(world, its);
      const moment = world.now().epochMicroseconds;
      const taken = world.movement(its.payment, its.shop.merchant, {
        ...{ providerReference: its.payment.theirs ?? "", status: "reversed", code: "TAKEN_BACK", reversedAt: moment },
      });
      world.holdRefunds();
      // Each message is a job of its own: the one told first is taken first.
      for (const movement of first === "return" ? [back, taken] : [taken, back]) {
        await world.tell(movement);
        world.clock.advance(SECOND);
      }
      await inTurn(world, its.order, [() => world.work(), () => world.work()]);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 15_000, over: true });
      const refund = await its.refund();
      // Either way, no more than the partner holds for this sale goes back to its buyer.
      expect(["cancelled", "submitted"]).toContain(refund.state);
      if (first === "taking back") expect(refund.state).toBe("cancelled");
      // The shop reads what it still has to give back, or that nothing is.
      const [ended] = await world.sql<{ text: string }[]>`
        SELECT e.text FROM app.branch_case b JOIN app.branch_case_event e ON e.branch_case_id = b.id AND e.kind = 'decided'
        WHERE b.order_id = ${its.order} AND b.kind = 'payment_taken_back'`;
      expect(ended?.text).toMatch(
        first === "return"
          ? /vous n’avez rien à rembourser\.$/u
          : /la somme à rendre est déjà indiquée dans l’autre dossier de cette vente\.$/u,
      );
    })(),
  );
});
