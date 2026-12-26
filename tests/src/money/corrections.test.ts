// The corrections of our accounts about a difference with the partner (proposeStudioDifferenceCorrection,
// decideStudioCorrection; spec §16; S12; F13; T7, T24, T34, T38 to T43, T54; FQ127; docs/plans/stage-4-corrections.md
// section 3): what each kind does to the franc, two people for each, what makes one out of date, and what the partner says
// of the same movement after. ./statements.test.ts has how a difference is found, and ./corrections-after.test.ts what a
// correction leaves in doubt.
import { randomUUID } from "node:crypto";
import { ensureStatements, PartnerUnreachable, type Movement } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { send } from "../support/money-cases.ts";
import { debtOf, owing } from "../support/paid-cases.ts";
import { answered, people, readAs, refusal, someone, type Json } from "./asks.ts";
import {
  attachAnswer,
  correct,
  decided,
  deciding,
  journal,
  lineOf,
  never,
  NOTE,
  NOTHING,
  offered,
  proposed,
  proposing,
  readDifference,
  refundOf,
  stated,
  states,
  two,
  WHY,
} from "./correction-world.ts";
import { removeOrders } from "./orders.ts";
import { acts, asked, DAY, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  prepare,
  recordPayout,
  sendNow,
  sold,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { amend, compared, differencesOf, differenceSteps, nextDay, onlyDifference, today } from "./statement-world.ts";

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

const stateOf = async (world: PaymentWorld, who: string, id: string) => (await readDifference(world, who, id))["state"];

/** A payment of 16 000 for the 15 000 asked, as its message and its record say, and its difference. */
async function more(world: PaymentWorld, amount = 16_000) {
  const its = await asked(world);
  world.record(its.say({ amount }));
  await world.tell(its.say({ amount }));
  await world.pass(MINUTE);
  const payment = await world.payment(its.order);
  expect(payment).toMatchObject({ state: "to_verify", trouble: "wrong_amount", taken: amount });
  return { ...its, payment, id: (await onlyDifference(world)).id };
}
/** « Rendre cet argent » (./give-back.test.ts). */
const giveBack = (world: PaymentWorld, who: string, id: string, version: unknown) =>
  send(...([world, who, `/v1/studio/differences/${id}/returns`, { reason: "La commande est annulée." }] as const), {
    version: Number(version),
    key: randomUUID(),
  });

describe("our side is right: `keep_ours`, on the partner's written answer (FQ127; T34)", () => {
  it(
    "of a payment its statement leaves out: nothing moves, its sale is payable again, and nothing opens again",
    trial(async (world) => {
      await ensureStatements(world);
      const who = await two(world);
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.plays.misstate(sale.payment.theirs ?? "", "collection", null);
      await world.pass(HELD_FOR + DAY / 2);
      const { id } = await onlyDifference(world);
      const before = await readDifference(world, who.author, id);
      expect(before).toMatchObject({ state: "open", corrections: [], blocks: [{ sale_id: sale.order }] });
      expect(offered(before)).toEqual({
        keep_ours: {
          ...{ ...NOTHING, amount_xof: 0, needs_proof: true },
          frees: [
            {
              ...{ sale_id: sale.order, reference: expect.any(String) as string, share_xof: 15_000 },
              ...{ branch: expect.any(Object) as object, still_held_by: [] },
            },
          ],
        },
      });
      // Not before the partner's written answer is there.
      expect(await refusal(proposing(world, who.author, id, "keep_ours", before["version"]))).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
      expect(offered(await attachAnswer(world, who.author, id))["keep_ours"]).toMatchObject({ needs_proof: false });

      const waiting = await proposed(world, who.author, id, "keep_ours");
      expect(waiting).toMatchObject({
        ...{ difference_id: id, kind: "keep_ours", state: "proposed", reason: WHY, version: 1, can_approve: false },
        by: { user_id: who.author },
      });
      expect(await readDifference(world, who.approver, id)).toMatchObject({
        ...{ state: "correction_proposed", options: [], corrections: [{ id: waiting["id"], can_approve: true }] },
      });
      // It holds what it held until someone else approves it.
      await prepare(world);
      expect(await payoutsOf(world, shop)).toEqual([]);

      const entries = await journal(world, sale.payment.debit);
      const after = await decided(world, who.approver, waiting["id"], "approve");
      expect(after).toMatchObject({
        ...{ id: waiting["id"], state: "approved", decided_by: { user_id: who.approver }, decision_note: NOTE },
        ...{ can_approve: false, version: 2, effect: waiting["effect"] },
      });
      expect(await journal(world, sale.payment.debit)).toEqual(entries);
      expect(await readDifference(world, who.author, id)).toMatchObject({
        ...{ state: "settled", settled_by: "correction", options: [], blocks: [], can_check: false },
        corrections: [{ id: waiting["id"], state: "approved" }],
      });
      expect((await differenceSteps(world, id)).slice(-4)).toEqual([
        ...["proof_added by an operator", "proposed by an operator", "approved by an operator", "settled"],
      ]);
      // What finance was shown is what happens: its sale leaves with the next payout.
      await prepare(world);
      expect((await onlyPayout(world, shop)).pays).toEqual([sale.order]);
      // Asked once more, the partner says as it did: its statement still lacks it, and two people settled that.
      await world.hint(sale.payment);
      await nextDay(world);
      expect(await onlyDifference(world)).toMatchObject({ id, settled: true });
    }),
  );
  it(
    "of a payment its record denies too: it stands as we posted it, and what's owed of it leaves",
    scripted(async (world) => {
      const who = await two(world);
      const its = await asked(world);
      world.record(its.say());
      await world.tell(its.say());
      await world.pass(MINUTE);
      world.record();
      amend(world, today(world), () => []);
      await nextDay(world);
      await world.pass(HOUR);
      const payment = await world.payment(its.order);
      expect(payment).toMatchObject({ state: "to_verify", trouble: "answers_disagree", pays: true });
      const { id } = await onlyDifference(world);
      await correct(world, who, id, "keep_ours");
      await world.pass(HOUR);
      expect(await world.payment(its.order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
      expect(await onlyDifference(world)).toMatchObject({ id, settled: true });
      // Its record says something else now, neither what it said nor what we hold: that's in doubt again.
      world.record(its.say({ amount: 9_000 }));
      await world.hint(payment);
      await world.pass(HOUR);
      expect(await world.payment(its.order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
    }),
  );
  it(
    "of a refund the partner says it made for less: it's confirmed at our sum, at the partner's moment",
    scripted(async (world) => {
      const who = await two(world);
      const { payment, refund, said, id } = await refundOf(world, 5_000);
      // Nobody decides anything before the statement of its day.
      expect(await readDifference(world, who.author, id)).toMatchObject({ options: [] });
      await nextDay(world);
      expect(offered(await readDifference(world, who.author, id))).toEqual({
        keep_ours: { ...NOTHING, amount_xof: 0, confirms_xof: 15_000, frees: [], needs_proof: true },
      });
      await correct(world, who, id, "keep_ours");
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 15_000]]);
      expect(await world.money(payment)).toEqual({});
      const [entry] = await world.sql<[{ at: string }]>`
        SELECT (extract(epoch FROM happened_at) * 1000000)::int8::text AS at FROM app.journal_entry
        WHERE debit_id = ${payment.debit} AND kind = 'refund_confirmed'`;
      expect(BigInt(entry.at)).toBe(said.effectiveAt);
      // It says so again, by message and in its record: what two people settled stays so.
      await world.tell(said);
      await world.pass(HOUR);
      const steps = await world.refundSteps(refund.id);
      expect(steps.filter((step) => step.startsWith("confirmed"))).toHaveLength(1);
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 15_000]]);
      expect(await onlyDifference(world)).toMatchObject({ id, settled: true });
      // Another sum is another difference.
      const other = { ...said, amount: 4_000 };
      world.recordRefund(other);
      await world.tell(other);
      await world.pass(HOUR);
      expect((await differencesOf(world)).map(({ settled, theirs }) => [settled, theirs])).toEqual([
        [true, 5_000],
        [false, 4_000],
      ]);
    }),
  );
  it(
    "of a payout the partner refused and its statement has: its sales are paid by another",
    trialOn(sql)(
      async (world) => {
        await ensureStatements(world);
        const who = await two(world);
        const shop = await paidShop(world);
        const sale = await sold(world, shop);
        await world.pass(HELD_FOR + DAY / 2);
        await prepare(world);
        const first = await onlyPayout(world, shop);
        await world.plays.play("payout", first.reference, "refused");
        await sendNow(world, who.approver, [first.id]);
        await world.pass(HOUR);
        expect(await onlyPayout(world, shop)).toMatchObject({ state: "refused" });
        const at = world.now().epochMicroseconds;
        amend(world, today(world), (lines) => [
          ...lines,
          {
            ...{ kind: "payout", direction: "out", currency: "XOF", merchant: shop.merchant, amount: 15_000 },
            ...{ providerReference: "SIM-VER-AFTERALL", reference: first.reference },
            effectiveAt: at,
          },
        ]);
        await nextDay(world);
        const { id } = await onlyDifference(world);
        const read = await readDifference(world, who.author, id);
        expect(offered(read)).toMatchObject({ keep_ours: { frees: [{ sale_id: sale.order, still_held_by: [] }] } });
        await correct(world, who, id, "keep_ours");
        await world.pass(DAY);
        await prepare(world);
        const payouts = await payoutsOf(world, shop);
        expect(payouts.map(({ state, trouble, pays }) => [state, trouble, pays])).toEqual([
          ["refused", null, []],
          ["preparing", null, [sale.order]],
        ]);
      },
      undefined,
      false,
    ),
  );
});

describe("what else our side may be right about", () => {
  /** A payment the partner took back, as its message told. */
  const takenBack = async (world: PaymentWorld): Promise<string> => {
    const { payment } = await paid(world);
    await world.plays.takeBack(payment.theirs ?? "");
    await world.pass(HOUR);
    return payment.debit ?? "";
  };
  /** All of what a shop owed given back, as a message told. */
  const repaid = async (world: PaymentWorld): Promise<string> => {
    const { debt, payment, shop } = await owing(world);
    await nextDay(world);
    await world.plays.repay(debt.reference, shop.merchant, 15_000);
    await world.pass(HOUR);
    expect(await debtOf(world, payment.debit)).toMatchObject({ back: 15_000, over: true });
    return payment.debit ?? "";
  };
  for (const [movement, kind] of [
    ["taken_back", "reversal"],
    ["shop_return", "repayment"],
  ] as const)
    it(
      `${movement}: what we heard stands, though its statement lacks it`,
      trial(async (world) => {
        await ensureStatements(world);
        const who = await two(world);
        const debit = movement === "taken_back" ? await takenBack(world) : await repaid(world);
        const entries = await journal(world, debit);
        amend(world, today(world), (lines) => lines.filter((line) => line.kind !== kind));
        await nextDay(world);
        const { id } = await onlyDifference(world);
        const read = await readDifference(world, who.author, id);
        expect(read).toMatchObject({ movement, kind: "ours_only" });
        expect(Object.keys(offered(read))).toEqual(["keep_ours"]);
        await correct(world, who, id, "keep_ours");
        await nextDay(world);
        expect(await onlyDifference(world)).toMatchObject({ id, settled: true });
        expect(await journal(world, debit)).toEqual(entries);
      }),
    );
  for (const [amount, kind] of [
    [14_000, "keep_ours"],
    [15_100, "partner_fee"],
    [15_100, "loss"],
  ] as const)
    it(
      `a payout made for ${String(amount)}, as ${kind}: it paid its sale, at our sum`,
      scripted(async (world) => {
        const who = await two(world);
        const shop = await paidShop(world);
        const sale = await sold(world, shop);
        await world.pass(HELD_FOR + DAY / 2);
        await prepare(world);
        const payout = await onlyPayout(world, shop);
        world.script.payout = new PartnerUnreachable("a test that says nothing yet");
        await sendNow(world, who.approver, [payout.id]);
        await world.work();
        const said = payoutMovement(world, payout, shop.merchant, { amount });
        recordPayout(world, said);
        await world.tell(said);
        await world.pass(HOUR);
        expect(await onlyPayout(world, shop)).toMatchObject({ state: "exception", trouble: "mismatch" });
        const { id } = await onlyDifference(world);
        expect(await readDifference(world, who.author, id)).toMatchObject({ options: [] });
        await (kind === "keep_ours" ? nextDay(world) : stated(world, said));
        const read = await readDifference(world, who.author, id);
        expect(Object.keys(offered(read)).sort()).toEqual(
          kind === "keep_ours" ? ["keep_ours"] : ["keep_ours", "loss", "partner_fee"],
        );
        expect(offered(read)[kind]).toMatchObject({ confirms_xof: 15_000 });
        await correct(world, who, id, kind);
        const settled = { state: "confirmed", trouble: null, amount: 15_000, pays: [sale.order] };
        expect(await onlyPayout(world, shop)).toMatchObject(settled);
        expect(await world.money(sale.payment)).toEqual({});
        const extra = { keep_ours: [], partner_fee: ["partner_fee 100"], loss: ["money_out_lost 100"] };
        expect(await journal(world, null)).toEqual(extra[kind]);
        await world.tell(said);
        await world.pass(HOUR);
        expect(await onlyDifference(world)).toMatchObject({ id, settled: true });
        expect(await onlyPayout(world, shop)).toMatchObject(settled);
      }),
    );
});

describe("more than was asked is its order's after all: `match_payment` (spec §13; T35, T39)", () => {
  it(
    "its order is paid, and what's above goes back, once",
    scripted(async (world) => {
      const who = await two(world);
      const { order, payment, id } = await more(world);
      const [its] = await world.sql<[{ reference: string }]>`SELECT reference FROM app.paid_order WHERE id = ${order}`;
      const before = await readDifference(world, who.author, id);
      expect(before).toMatchObject({ give_back_xof: 16_000 });
      expect(offered(before)).toEqual({
        match_payment: {
          ...{ ...NOTHING, amount_xof: 16_000, refund_xof: 1_000, needs_proof: false, frees: [] },
          order: { id: order, reference: its.reference },
        },
      });
      const waiting = await proposed(world, who.author, id, "match_payment");
      // While it waits, that money isn't given back.
      const read = await readDifference(world, who.author, id);
      expect(read).not.toHaveProperty("give_back_xof");
      expect(await refusal(giveBack(world, who.author, id, read["version"]))).toEqual([409, "STATE_CONFLICT"]);

      await decided(world, who.approver, waiting["id"], "approve");
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", trouble: null, pays: true });
      expect((await world.steps(payment.id)).at(-1)).toBe("confirmed");
      expect(await journal(world, payment.debit)).toEqual(["payment_unexplained 16000", "unexplained_matched 16000"]);
      expect(await world.money(payment)).toEqual({
        ...{ partner_clearing: 16_000, customer_funds_pending: 15_000, buyer_refund_payable: 1_000 },
      });
      expect((await world.refunds(payment.debit ?? "")).map(({ amount }) => amount)).toEqual([1_000]);
      // Its record and a statement say the same again: nothing opens.
      await world.hint(payment);
      await world.pass(HOUR);
      expect(await onlyDifference(world)).toMatchObject({ id, settled: true });
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true });
      // The order goes on as any paid one.
      await acts(world, order).end("buyer_cancelled");
      expect((await world.refunds(payment.debit ?? "")).map(({ amount }) => amount)).toEqual([1_000, 15_000]);
    }),
  );
  it(
    "never for less than was asked, nor once its order no longer waits",
    scripted(async (world) => {
      const who = await two(world);
      const { order, id } = await more(world);
      const waiting = await proposed(world, who.author, id, "match_payment");
      await acts(world, order).end("buyer_cancelled");
      // It would no longer do what was shown: it's out of date, and moves nothing.
      expect(await readDifference(world, who.approver, id)).toMatchObject({
        ...{ state: "open", options: [], give_back_xof: 16_000 },
        corrections: [{ id: waiting["id"], state: "outdated", can_approve: false }],
      });
      for (const decision of ["approve", "refuse"] as const)
        expect(await refusal(deciding(world, who.approver, waiting["id"], decision))).toEqual([409, "PREVIEW_STALE"]);
      // Its money goes back instead, and the correction ends with it.
      const { version } = await readDifference(world, who.author, id);
      const back = await giveBack(world, who.author, id, version);
      expect(readAs("giveBackStudioDifference", back)).toMatchObject({
        ...{ state: "settled", settled_by: "given_back", corrections: [{ state: "outdated" }] },
      });
      expect(await differenceSteps(world, id)).toEqual([
        ...["found", "proposed by an operator", "given_back by an operator", "outdated", "settled"],
      ]);
      expect(await refusal(deciding(world, who.approver, waiting["id"], "approve", 2))).toEqual([409, "PREVIEW_STALE"]);
    }),
  );
  it(
    "nor when it took less",
    scripted(async (world) => {
      const { author } = await two(world);
      const { id } = await more(world, 14_000);
      expect(await readDifference(world, author, id)).toMatchObject({ options: [], give_back_xof: 14_000 });
    }),
  );
});

describe("money that left for nothing of ours: `partner_fee` and `loss` (T38, T40)", () => {
  it(
    "its own fee, and a withdrawal nobody explains: each leaves our books too, the day it's approved",
    trial(async (world) => {
      await ensureStatements(world);
      const who = await two(world);
      await paid(world);
      await world.plays.charge(300);
      await world.plays.withdraw(2_000);
      await nextDay(world);
      expect(await compared(world, today(world, -1))).toMatchObject({ theirs: 12_700, ours: 15_000 });
      const [fee, out] = await differencesOf(world);
      for (const its of [fee, out]) {
        const sum = its?.theirs ?? 0;
        expect(offered(await readDifference(world, who.author, its?.id ?? ""))).toEqual({
          keep_ours: { ...NOTHING, amount_xof: 0, frees: [], needs_proof: true },
          partner_fee: { ...NOTHING, amount_xof: sum, frees: [], needs_proof: false },
          loss: { ...NOTHING, amount_xof: sum, lost_xof: sum, frees: [], needs_proof: false },
        });
      }
      await correct(world, who, fee?.id ?? "", "partner_fee");
      await correct(world, who, out?.id ?? "", "loss");
      expect(await journal(world, null)).toEqual(["partner_fee 300", "money_out_lost 2000"]);
      await nextDay(world);
      expect(await compared(world, today(world, -1))).toMatchObject({ theirs: 12_700, ours: 12_700 });
      const [statement] = (await answered(world, who.author, "listStudioStatements", "/v1/studio/statements"))[
        "items"
      ] as Json[];
      const read = await answered(
        world,
        who.author,
        "getStudioStatement",
        `/v1/studio/statements/${String(statement?.["id"])}`,
      );
      expect(read).toMatchObject({ ours: { corrections_xof: -2_300 }, gap_xof: 0, to_cover_xof: 2_300 });
      expect((await differencesOf(world)).map(({ settled }) => settled)).toEqual([true, true]);
    }),
  );
  it(
    "a refund that left twice: what its buyer had by mistake counts as given back to them (T39)",
    trial(async (world) => {
      const who = await two(world);
      const sale = await paid(world);
      await sale.price(12_000);
      await world.pass(HOUR);
      amend(world, today(world), (lines) => [
        ...lines,
        { ...lineOf(lines, "refund"), providerReference: "SIM-REF-AGAIN" },
      ]);
      await nextDay(world);
      const { id } = await onlyDifference(world);
      const read = await readDifference(world, who.author, id);
      expect(Object.keys(offered(read)).sort()).toEqual(["keep_ours", "loss"]);
      expect(offered(read)["loss"]).toMatchObject({ amount_xof: 3_000, lost_xof: 3_000 });
      await correct(world, who, id, "loss");
      expect(await world.money(sale.payment)).toEqual({
        ...{ partner_clearing: 9_000, conditional_merchant_payable: 12_000, losses_allocated: 3_000 },
      });
      await sale.end("not_supplied");
      await world.pass(HOUR);
      // Of the 15 000 paid, the buyer had 6 000: 9 000 are still theirs.
      expect(await states(world, sale.payment.debit)).toEqual([
        ["confirmed", null, 3_000],
        ["confirmed", null, 9_000],
      ]);
      expect(await world.money(sale.payment)).toEqual({});
      expect((await differencesOf(world)).filter(({ settled }) => !settled)).toEqual([]);
    }),
  );
  for (const [kind, held] of [
    ["partner_fee", {}],
    ["loss", { partner_clearing: -100, losses_allocated: 100 }],
  ] as const)
    it(
      `a refund made for more than asked, as ${kind}: it's confirmed at our sum, and the rest is accounted for`,
      scripted(async (world) => {
        const who = await two(world);
        const { payment, said, id } = await refundOf(world, 15_100);
        await stated(world, said);
        const read = await readDifference(world, who.author, id);
        expect(Object.keys(offered(read)).sort()).toEqual(["keep_ours", "loss", "partner_fee"]);
        expect(offered(read)[kind]).toMatchObject({ amount_xof: 100, lost_xof: kind === "loss" ? 100 : 0 });
        await correct(world, who, id, kind);
        expect(await states(world, payment.debit)).toEqual([["confirmed", null, 15_000]]);
        expect(await world.money(payment)).toEqual(held);
        expect(await journal(world, null)).toEqual(kind === "partner_fee" ? ["partner_fee 100"] : []);
        await world.tell(said);
        await world.pass(HOUR);
        expect(await onlyDifference(world)).toMatchObject({ id, settled: true });
        // More left since, as its record says and a later statement has: our books have what was accounted for as gone.
        world.recordRefund({ ...said, amount: 15_250 });
        await stated(world, { ...said, amount: 150, effectiveAt: world.now().epochMicroseconds });
        const other = await readDifference(
          world,
          who.author,
          (await differencesOf(world)).find(({ settled }) => !settled)?.id ?? "",
        );
        expect(other).toMatchObject({ kind: "amount", ours: { amount_xof: 15_100 }, partner: { amount_xof: 15_250 } });
        expect(offered(other)[kind]).toMatchObject({ amount_xof: 150 });
      }),
    );
  it(
    "a payout that left twice: no sale's money, nor its shop's",
    trial(async (world) => {
      await ensureStatements(world);
      const who = await two(world);
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR + DAY / 2);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      await sendNow(world, who.approver, [payout.id]);
      await world.pass(HOUR);
      amend(world, today(world), (lines) => [
        ...lines,
        { ...lineOf(lines, "payout"), providerReference: "SIM-VER-AGAIN" },
      ]);
      await nextDay(world);
      const { id } = await onlyDifference(world);
      const read = await readDifference(world, who.author, id);
      expect(read).toMatchObject({ movement: "payout", kind: "twice", blocks: [] });
      expect(Object.keys(offered(read)).sort()).toEqual(["keep_ours", "loss"]);
      await correct(world, who, id, "loss");
      expect(await journal(world, null)).toEqual(["money_out_lost 15000"]);
      expect(await world.money(sale.payment)).toEqual({});
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", trouble: null, amount: 15_000 });
      await nextDay(world);
      expect(await compared(world, today(world, -1))).toMatchObject({ ours: -15_000 });
    }),
  );
});

describe("two people, once (FQ127; T7, T40, T54)", () => {
  it(
    "its author never approves it, and may refuse it; then another may be proposed",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      await world.plays.charge(300);
      await nextDay(world);
      const { id } = await onlyDifference(world);
      const first = await proposed(world, who.author, id, "loss");
      // One at a time.
      const { version } = await readDifference(world, who.author, id);
      expect(await refusal(proposing(world, who.author, id, "partner_fee", version))).toEqual([409, "STATE_CONFLICT"]);
      // Theirs names what's refused them, and a role's nothing.
      for (const [person, param] of [
        [who.author, "decision"],
        [await someone(world, "support"), undefined],
      ] as const) {
        const { statusCode, body } = await deciding(world, person, first["id"], "approve");
        expect([statusCode, (JSON.parse(body) as Json)["code"], (JSON.parse(body) as Json)["param"]]).toEqual([
          ...[403, "FORBIDDEN"],
          param,
        ]);
      }
      expect(await decided(world, who.author, first["id"], "refuse")).toMatchObject({
        ...{ state: "refused", decided_by: { user_id: who.author }, version: 2 },
      });
      expect(await stateOf(world, who.author, id)).toBe("open");
      expect(await refusal(deciding(world, who.approver, first["id"], "approve", 2))).toEqual([409, "STATE_CONFLICT"]);
      expect(await refusal(deciding(world, who.approver, first["id"], "approve", 1))).toEqual([
        409,
        "VERSION_CONFLICT",
      ]);
      await world.pass(MINUTE);
      const second = await proposed(world, who.author, id, "partner_fee");
      await decided(world, who.approver, second["id"], "approve");
      expect(await journal(world, null)).toEqual(["partner_fee 300"]);
      const { corrections } = await readDifference(world, who.author, id);
      expect((corrections as Json[]).map(({ kind, state }) => [kind, state])).toEqual([
        ["partner_fee", "approved"],
        ["loss", "refused"],
      ]);
      expect(
        await refusal(
          proposing(world, who.author, id, "loss", (await readDifference(world, who.author, id))["version"]),
        ),
      ).toEqual([409, "STATE_CONFLICT"]);
      const trail = await world.sql<{ line: string }[]>`
        SELECT concat_ws(' ', action, target_type, target_id, reason) AS line FROM app.audit_event
        WHERE actor_id = ANY (${[who.author, who.approver]}) AND action LIKE '%correct%' ORDER BY occurred_at, id`;
      expect(trail.map(({ line }) => line).sort()).toEqual(
        [
          `difference.propose_correction difference ${id} ${WHY}`,
          `correction.refuse correction ${String(first["id"])} ${NOTE}`,
          `difference.propose_correction difference ${id} ${WHY}`,
          `correction.approve correction ${String(second["id"])} ${NOTE}`,
        ].sort(),
      );
    }),
  );
  it(
    "sent again under its key, each answers what it did; to nobody without the role",
    trial(async (world) => {
      const who = await two(world);
      const support = await someone(world, "support");
      await paid(world);
      await world.plays.charge(300);
      await nextDay(world);
      const { id } = await onlyDifference(world);
      const [key, other] = [randomUUID(), randomUUID()];
      const { version } = await readDifference(world, who.author, id);
      const once = readAs(
        "proposeStudioDifferenceCorrection",
        await proposing(world, who.author, id, "loss", version, key),
      );
      const again = await proposing(world, who.author, id, "loss", version, key);
      expect(readAs("proposeStudioDifferenceCorrection", again)["corrections"]).toEqual(once["corrections"]);
      expect(await refusal(proposing(world, who.author, id, "partner_fee", version, key))).toEqual([
        409,
        "IDEMPOTENCY_MISMATCH",
      ]);
      const [{ id: correction } = {}] = once["corrections"] as Json[];
      const approved = readAs(
        "decideStudioCorrection",
        await deciding(world, who.approver, correction, "approve", 1, other),
      );
      expect(
        readAs("decideStudioCorrection", await deciding(world, who.approver, correction, "approve", 1, other)),
      ).toEqual(approved);
      expect(await journal(world, null)).toEqual(["money_out_lost 300"]);
      for (const refusing of [
        proposing(world, support, id, "loss", version),
        deciding(world, support, correction, "refuse", 2),
        proposing(world, support, "dif_none", "loss", 1),
        deciding(world, support, "cor_none", "refuse", 1),
      ])
        expect(await refusal(refusing)).toEqual([403, "FORBIDDEN"]);
      expect(await refusal(deciding(world, who.author, "cor_none", "refuse", 1))).toEqual([404, "NOT_FOUND"]);
    }),
  );
  it(
    "is found in the list among those that wait for someone, and among no other",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      await world.plays.charge(300);
      await world.plays.withdraw(2_000);
      await nextDay(world);
      const [fee, out] = (await differencesOf(world)).map(({ id }) => id);
      const waiting = await proposed(world, who.author, fee ?? "", "partner_fee");
      const listed = async (query: string) =>
        (
          (await answered(world, who.author, "listStudioDifferences", `/v1/studio/differences${query}`))[
            "items"
          ] as Json[]
        ).map(({ id, state }) => [id, state]);
      // Both were found at the same instant: their ids say which comes first.
      const both = await listed("");
      expect(both).toHaveLength(2);
      expect(both).toEqual(
        expect.arrayContaining([
          [fee, "correction_proposed"],
          [out, "open"],
        ]),
      );
      expect(await listed("?state=correction_proposed")).toEqual([[fee, "correction_proposed"]]);
      expect(await listed("?state=open")).toEqual([[out, "open"]]);
      await decided(world, who.approver, waiting["id"], "approve");
      expect(await listed("?state=correction_proposed")).toEqual([]);
      expect(await listed("?state=settled")).toEqual([[fee, "settled"]]);
    }),
  );
});

describe("what comes first makes it out of date (T34, T43; ADR-077)", () => {
  it(
    "the partner says another sum: it's written so, and another may be proposed",
    scripted(async (world) => {
      const who = await two(world);
      const { said, id, payment } = await refundOf(world, 15_100);
      await nextDay(world);
      await attachAnswer(world, who.author, id);
      // Its message and its record alone take nothing out of our books.
      expect(Object.keys(offered(await readDifference(world, who.author, id)))).toEqual(["keep_ours"]);
      const first = await proposed(world, who.author, id, "keep_ours");
      const again: Movement = { ...said, amount: 15_300 };
      world.recordRefund(again);
      await world.tell(again);
      await world.pass(HOUR);
      expect(await readDifference(world, who.approver, id)).toMatchObject({
        ...{
          state: "open",
          partner: { amount_xof: 15_300 },
          corrections: [{ id: first["id"], state: "outdated", version: 2 }],
        },
      });
      expect(await differenceSteps(world, id)).toContain("outdated");
      expect(await refusal(deciding(world, who.approver, first["id"], "approve", 2))).toEqual([409, "PREVIEW_STALE"]);
      // Its statement has the first of the two, and its record the other: nobody can say what was lost.
      await stated(world, { ...said, effectiveAt: world.now().epochMicroseconds });
      expect(Object.keys(offered(await readDifference(world, who.author, id)))).toEqual(["keep_ours"]);
      world.recordRefund(said);
      await world.tell(said);
      await world.pass(HOUR);
      await decided(world, who.approver, (await proposed(world, who.author, id, "loss"))["id"], "approve");
      expect(await world.money(payment)).toEqual({ partner_clearing: -100, losses_allocated: 100 });
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 15_000]]);
    }),
  );
  it(
    "the partner says what we have, then its statement does: the difference is settled by it, and so is the wait",
    scripted(async (world) => {
      const who = await two(world);
      const { said, id, payment } = await refundOf(world, 15_100);
      await nextDay(world);
      await attachAnswer(world, who.author, id);
      // Its message and its record alone take nothing out of our books.
      expect(Object.keys(offered(await readDifference(world, who.author, id)))).toEqual(["keep_ours"]);
      const first = await proposed(world, who.author, id, "keep_ours");
      const right = { ...said, amount: 15_000 };
      world.recordRefund(right);
      await world.tell(right);
      await world.pass(HOUR);
      // The statement of its day lacked it.
      expect(await readDifference(world, who.approver, id)).toMatchObject({
        ...{ state: "open", kind: "ours_only", corrections: [{ id: first["id"], state: "outdated" }] },
      });
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 15_000]]);
      expect(await world.money(payment)).toEqual({});
      await stated(world, { ...right, effectiveAt: world.now().epochMicroseconds });
      expect(await readDifference(world, who.approver, id)).toMatchObject({ state: "settled", settled_by: "partner" });
    }),
  );
  it(
    "a sale freed no more than was said is freed all the same; one freed more than was said is not",
    scripted(async (world) => {
      const who = await two(world);
      const shop = await paidShop(world);
      const its = await asked(world, { branchId: shop.branch, variantId: shop.variant });
      world.record(its.say());
      await world.tell(its.say());
      await world.pass(MINUTE);
      await acts(world, its.order).price(15_000);
      await acts(world, its.order).handOver();
      amend(world, today(world), () => []);
      await nextDay(world);
      await world.pass(HOUR);
      const { id } = await onlyDifference(world);
      const payment = await world.payment(its.order);
      const frees = (read: Json) => (offered(read)["keep_ours"]?.["frees"] as Json[])[0]?.["still_held_by"];
      expect(frees(await attachAnswer(world, who.author, id))).toEqual([]);
      const first = await proposed(world, who.author, id, "keep_ours");
      // Its payment is asked about again, which holds it too: approving frees it of the difference alone.
      const quiet = async () => {
        world.script.answer = new PartnerUnreachable("a test that says nothing yet");
        await world.hint(payment);
        await world.pass(0);
      };
      await quiet();
      expect(await readDifference(world, who.approver, id)).toMatchObject({
        state: "correction_proposed",
        // It says what approving it would do now, and not what was shown to whoever proposed it.
        corrections: [
          { id: first["id"], can_approve: true, effect: { frees: [{ still_held_by: ["partner_difference"] }] } },
        ],
      });
      await decided(world, who.author, first["id"], "refuse");
      expect(frees(await readDifference(world, who.author, id))).toEqual(["partner_difference"]);
      await world.pass(MINUTE);
      const second = await proposed(world, who.author, id, "keep_ours");
      // It answers: nothing else holds that sale now, which nobody was shown.
      world.record(its.say());
      await world.pass(HOUR);
      expect(await refusal(deciding(world, who.approver, second["id"], "approve"))).toEqual([409, "PREVIEW_STALE"]);
      expect(await stateOf(world, who.author, id)).toBe("open");
    }),
  );
  it(
    "another refund of the same payment on its way is waited for",
    scripted(async (world) => {
      const who = await two(world);
      const sale = await paid(world);
      await sale.price(12_000);
      await world.pass(HOUR);
      world.holdRefunds();
      await sale.end("not_supplied");
      await world.pass(MINUTE);
      const [, second] = await world.refunds(sale.payment.debit ?? "");
      expect(second).toMatchObject({ state: "submitted", amount: 12_000 });
      amend(world, today(world), (lines) => [
        ...lines,
        { ...lineOf(lines, "refund"), providerReference: "SIM-REF-AGAIN" },
      ]);
      await nextDay(world);
      const { id } = await onlyDifference(world);
      const read = await readDifference(world, who.author, id);
      expect(read).toMatchObject({ options: [], options_wait_for: { kind: "refund", id: second?.id } });
      expect(await refusal(proposing(world, who.author, id, "loss", read["version"]))).toEqual([409, "STATE_CONFLICT"]);
      const said = world.refundMovement(second ?? never(), await world.merchantOf(sale.order));
      world.recordRefund(said);
      await world.tell(said);
      await world.pass(MINUTE);
      const after = await readDifference(world, who.author, id);
      expect(after).not.toHaveProperty("options_wait_for");
      expect(Object.keys(offered(after)).sort()).toEqual(["keep_ours", "loss"]);
    }),
  );
});

describe("a correction and something else at once (T24, T54; ADR-077)", () => {
  it(
    "two people approve it: it's applied once",
    trial(async (world) => {
      const who = await two(world);
      const other = await someone(world, "finance");
      const sale = await paid(world);
      await sale.price(12_000);
      await world.pass(HOUR);
      amend(world, today(world), (lines) => [
        ...lines,
        { ...lineOf(lines, "refund"), providerReference: "SIM-REF-AGAIN" },
      ]);
      await nextDay(world);
      const { id } = await onlyDifference(world);
      const waiting = await proposed(world, who.author, id, "loss");
      const answers: number[] = [];
      const by = (whom: string) => async () => {
        answers.push((await deciding(world, whom, waiting["id"], "approve")).statusCode);
      };
      await inTurn(world, sale.order, [by(who.approver), by(other)]);
      expect(answers.sort()).toEqual([201, 409]);
      expect(await world.money(sale.payment)).toMatchObject({ losses_allocated: 3_000 });
    }),
  );
  for (const first of ["the approval", "the partner's word"] as const)
    it(
      `${first} first, of a payment approved while the partner takes it back`,
      scripted(async (world) => {
        const who = await two(world);
        const { order, say, payment, id } = await more(world);
        const waiting = await proposed(world, who.author, id, "match_payment");
        let answer = 0;
        const approving = async () => {
          answer = (await deciding(world, who.approver, waiting["id"], "approve")).statusCode;
        };
        const at = world.now().epochMicroseconds;
        const back = say({ amount: 16_000, status: "reversed", reversedAt: at });
        world.record(back);
        const word = async () => {
          await world.tell(back);
          await world.work();
        };
        await inTurn(world, order, first === "the approval" ? [approving, word] : [word, approving]);
        await world.pass(HOUR);
        expect(answer).toBe(first === "the approval" ? 201 : 409);
        expect(await world.payment(order)).toMatchObject({ state: "reversed" });
        // Its buyer has it all again, and nothing is owed twice.
        expect(await world.money(payment)).toEqual({});
        expect(world.askedBack.filter((call) => call.startsWith("send"))).toEqual([]);
      }),
    );
});
