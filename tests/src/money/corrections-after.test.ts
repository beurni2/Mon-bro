// What a correction of our accounts leaves in doubt, and what the partner says after it (spec §16; S12; F13; T1, T24, T34,
// T39 to T43; FQ127; docs/plans/stage-4-corrections.md section 3): what was written off is compared as what we recorded is,
// and nothing goes on while a word of the partner's isn't settled. ./corrections.test.ts has each kind, and two people.
import { ensureStatements, type Movement, type StatementLine } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { debtOf, owing } from "../support/paid-cases.ts";
import { answered, people, refusal, someone, type Json } from "./asks.ts";
import {
  attachAnswer,
  correct,
  deciding,
  holding,
  journal,
  kinds,
  lineOf,
  never,
  NOTHING,
  offered,
  open,
  proposed,
  readDifference,
  refunded,
  refundOf,
  stated,
  states,
  two,
} from "./correction-world.ts";
import { removeOrders } from "./orders.ts";
import { acts, asked, HOUR, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import { paidShop } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { amend, compared, differencesOf, nextDay, today } from "./statement-world.ts";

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

describe("only what a statement has leaves our books (T34, T40)", () => {
  it(
    "a refund told twice by messages, that its statement has once: our side kept holds until a statement has both",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment } = await refunded(world);
      const second = say({ providerReference: "SIM-REF-AGAIN" });
      world.recordRefund(first, second);
      await world.tell(second);
      await world.pass(HOUR);
      const { id, kind } = await open(world);
      expect(kind).toBe("twice");
      // Nobody decides anything before the statement of its day.
      expect(await readDifference(world, who.author, id)).toMatchObject({ options: [] });
      await stated(world, first);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
      expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
      await correct(world, who, id, "keep_ours");
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
      expect(await world.money(payment)).toMatchObject({ partner_clearing: 12_000 });
      // What's said of it again changes nothing. A statement that has the second one does: it can be written off now.
      await world.tell(second);
      await world.pass(HOUR);
      expect((await differencesOf(world)).map(({ settled }) => settled)).toEqual([true]);
      await stated(world, { ...second, effectiveAt: world.now().epochMicroseconds });
      const later = await open(world);
      expect(later).toMatchObject({ kind: "twice", ours: 3_000, theirs: 3_000, times: 2 });
      expect(kinds(await readDifference(world, who.author, later.id))).toEqual(["keep_ours", "loss"]);
      await correct(world, who, later.id, "loss");
      expect(await world.money(payment)).toMatchObject({ partner_clearing: 9_000, losses_allocated: 3_000 });
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
    }),
  );
  it(
    "700 more under its reference that only a message has, while its statement has the refund: nobody writes them off",
    scripted(async (world) => {
      const { author } = await two(world);
      const { say, first } = await refunded(world);
      const extra = say({ providerReference: "SIM-REF-PLUS", amount: 700 });
      world.recordRefund(first, extra);
      await world.tell(extra);
      await stated(world, first);
      await world.pass(HOUR);
      const { id, theirs } = await open(world);
      expect(theirs).toBe(700);
      expect(kinds(await readDifference(world, author, id))).toEqual(["keep_ours"]);
      // It never left, says the partner: nothing is left to settle.
      world.recordRefund(first, { ...extra, status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null });
      await world.tell({ ...extra, status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null });
      await world.pass(HOUR);
      expect(await readDifference(world, author, id)).toMatchObject({ state: "settled", settled_by: "partner" });
    }),
  );
  it.each([
    ["failed", { status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null }],
    ["came back", { status: "reversed", code: "TAKEN_BACK" }],
  ] as const)("nor a second refund that its statement has, while its record says that it %s", (_, over) =>
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment } = await refunded(world);
      const second = say({ providerReference: "SIM-REF-AGAIN" });
      const gone = { ...second, ...over, ...(over.status === "reversed" && { reversedAt: second.effectiveAt }) };
      world.recordRefund(first, gone);
      await world.tell(second);
      await stated(world, first, second);
      await world.pass(HOUR);
      const { id } = await open(world);
      const read = await attachAnswer(world, who.author, id);
      expect(kinds(read)).toEqual(["keep_ours"]);
      // On its written answer, one that failed is settled. One that came back isn't, before a statement has its return.
      const after = over.status === "failed" ? null : "mismatch";
      expect(holding(read, "keep_ours").flat().includes("partner_difference")).toBe(after !== null);
      await correct(world, who, id, "keep_ours");
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", after, 3_000]]);
    })(),
  );
  it(
    "our side kept of a refund made for less, which a later statement shows again: that day has what's settled in it",
    scripted(async (world) => {
      const who = await two(world);
      const { id, said } = await refundOf(world, 14_000);
      await nextDay(world);
      await correct(world, who, id, "keep_ours");
      await stated(world, { ...said, effectiveAt: world.now().epochMicroseconds });
      expect((await differencesOf(world)).map(({ settled }) => settled)).toEqual([true]);
      const page = await answered(world, who.author, "listStudioStatements", "/v1/studio/statements");
      const [last] = page["items"] as Json[];
      expect(last).toMatchObject({ day: today(world, -1), state: "settled", lines: 1, same: 0 });
    }),
  );
  it(
    "what was written off is compared as what we recorded is: more of it back is a difference",
    trial(async (world) => {
      await ensureStatements(world);
      const who = await two(world);
      await paid(world);
      await world.plays.withdraw(2_000);
      let left = "";
      amend(world, today(world), (lines) => {
        left = lineOf(lines, "withdrawal").providerReference;
        return [...lines];
      });
      await nextDay(world);
      const first = await open(world);
      await correct(world, who, first.id, "loss");
      const back = (amount: number) => {
        const effectiveAt = world.now().epochMicroseconds;
        amend(world, today(world), (lines) => [
          ...lines,
          {
            ...{ kind: "withdrawal", direction: "in", currency: "XOF", merchant: null, reference: null, amount },
            ...{ providerReference: left, effectiveAt },
          },
        ]);
      };
      // A part of it comes back, then the rest.
      back(500);
      await nextDay(world);
      const { id } = await open(world);
      const read = await readDifference(world, who.author, id);
      expect(read).toMatchObject({ kind: "amount", ours: { amount_xof: 2_000, recorded: true }, gap_xof: 500 });
      expect(read).toMatchObject({ partner: { direction: "out", amount_xof: 1_500 } });
      expect(kinds(read)).toEqual(["keep_ours"]);
      back(1_500);
      await nextDay(world);
      expect(await readDifference(world, who.author, id)).toMatchObject({ kind: "ours_only", gap_xof: 2_000 });
      // Then more than ever left: all that came back is money in, another difference: our side kept, or Mon Bro's own.
      back(700);
      await nextDay(world);
      const more = await open(world);
      expect(more).toMatchObject({ kind: "partner_only", ours: null, theirs: 2_700 });
      expect(await readDifference(world, who.author, more.id)).toMatchObject({
        partner: { direction: "in" },
        options: [{ kind: "keep_ours" }, { kind: "own_money", effect: { amount_xof: 2_700 }, needs_proof: true }],
      });
      expect(await readDifference(world, who.author, id)).toMatchObject({ state: "settled", settled_by: "partner" });
      expect(await journal(world, null)).toEqual(["money_out_lost 2000"]);
    }),
  );
  it(
    "money that turns the other way is another difference, and what was proposed about the first ends",
    trial(async (world) => {
      await ensureStatements(world);
      const who = await two(world);
      await paid(world);
      await world.plays.withdraw(500);
      let line: StatementLine | undefined;
      amend(world, today(world), (lines) => {
        line = lineOf(lines, "withdrawal");
        return [...lines];
      });
      await nextDay(world);
      const first = await open(world);
      const waiting = await proposed(world, who.author, first.id, "loss");
      if (line === undefined) throw new Error("no line of it");
      const other = { ...line, direction: "in" as const, amount: 1_000 };
      const effectiveAt = world.now().epochMicroseconds;
      amend(world, today(world), (lines) => [...lines, { ...other, effectiveAt }]);
      await nextDay(world);
      expect(await readDifference(world, who.author, first.id)).toMatchObject({
        ...{ state: "settled", settled_by: "partner", corrections: [{ id: waiting["id"], state: "outdated" }] },
      });
      const back = await open(world);
      expect(await readDifference(world, who.author, back.id)).toMatchObject({
        ...{ kind: "partner_only", partner: { direction: "in", amount_xof: 500 }, gap_xof: 500 },
        options: [{ kind: "keep_ours" }, { kind: "own_money", effect: { amount_xof: 500 } }],
      });
      expect(await refusal(deciding(world, who.approver, waiting["id"], "approve", 2))).toEqual([409, "PREVIEW_STALE"]);
      expect(await compared(world, today(world, -1))).toMatchObject({ theirs: 15_500, ours: 15_000 });
    }),
  );
});

describe("money that left beside a refund or a payout of ours (spec §16)", () => {
  it(
    "700 more under its reference, and a refund and a payout of nobody's: a fee, a loss, or our side kept",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment } = await refunded(world);
      const extra = say({ providerReference: "SIM-REF-PLUS", amount: 700 });
      const nobody = (kind: "refund" | "payout"): Movement => ({
        ...say({ providerReference: `SIM-${kind}-X`, amount: 900 }),
        ...{ kind, reference: "Z9Z9-Z9Z9" },
      });
      await stated(world, first, extra, nobody("refund"), nobody("payout"));
      const found = await differencesOf(world);
      expect(found.map(({ kind, theirs }) => [kind, theirs]).sort()).toEqual([
        ["partner_only", 700],
        ["partner_only", 900],
        ["partner_only", 900],
      ]);
      for (const { id } of found)
        expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours", "loss", "partner_fee"]);
      for (const { id } of found) await correct(world, who, id, "loss");
      expect(await journal(world, null)).toEqual(["money_out_lost 900", "money_out_lost 900"]);
      // What its buyer had by mistake counts as given back to them (T39).
      expect(await world.money(payment)).toMatchObject({ losses_allocated: 700, partner_clearing: 11_300 });
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
      await nextDay(world);
      expect((await differencesOf(world)).map(({ settled }) => settled)).toEqual([true, true, true]);
    }),
  );
  it(
    "beside a refund that still waits: our side kept says nothing of the money we asked for, and it still waits",
    scripted(async (world) => {
      const who = await two(world);
      const sale = await paid(world);
      world.holdRefunds();
      await sale.end("buyer_cancelled");
      await world.pass(MINUTE);
      const [refund] = await world.refunds(sale.payment.debit ?? "");
      if (refund === undefined) throw new Error("no refund");
      const other = world.refundMovement(refund, "ANOTHER-SHOP", { amount: 700 });
      world.recordRefund(other);
      await stated(world, other);
      await world.pass(HOUR);
      expect(await states(world, sale.payment.debit)).toEqual([["exception", "mismatch", 15_000]]);
      const { id } = await open(world);
      const read = await readDifference(world, who.author, id);
      expect(offered(read)).toEqual({ keep_ours: { ...NOTHING, amount_xof: 0, frees: [], needs_proof: true } });
      await correct(world, who, id, "keep_ours");
      // The partner never refused it: it's not to be made again.
      expect(await states(world, sale.payment.debit)).toEqual([["exception", "mismatch", 15_000]]);
    }),
  );
});

describe("a word of the partner's that nothing settled keeps it in doubt (T34)", () => {
  it(
    "a third refund still in progress: the second isn't written off, nor anything settled, before it's over",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment, refund } = await refunded(world);
      const second = say({ providerReference: "SIM-REF-AGAIN" });
      const third = say({ providerReference: "SIM-REF-THIRD", status: "pending", effectiveAt: null });
      world.recordRefund(first, second, third);
      await world.tell(second);
      await stated(world, first, second);
      await world.pass(HOUR);
      const { id } = await open(world);
      const read = await readDifference(world, who.author, id);
      expect(kinds(read)).toEqual(["keep_ours"]);
      expect(holding(read, "keep_ours")).toEqual([expect.arrayContaining(["partner_difference"])]);
      world.recordRefund(first, second, { ...third, status: "failed", code: "ACCOUNT_CLOSED" });
      await world.hint(refund, "refund");
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
      expect(holding(await readDifference(world, who.author, id), "loss").flat()).not.toContain("partner_difference");
      await correct(world, who, id, "loss");
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
      expect((await differencesOf(world)).map(({ settled }) => settled)).toEqual([true]);
    }),
  );
  it(
    "a refund that came back, of another sum on its statement: our side kept of that sum leaves its return to settle",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment } = await refunded(world);
      const gone = say({ status: "reversed", code: "TAKEN_BACK", reversedAt: world.now().epochMicroseconds });
      world.recordRefund(gone);
      await world.tell(gone);
      await stated(world, { ...first, amount: 2_900 });
      await world.pass(HOUR);
      const { id } = await open(world);
      const read = await attachAnswer(world, who.author, id);
      expect(holding(read, "keep_ours")).toEqual([expect.arrayContaining(["partner_difference"])]);
      await correct(world, who, id, "keep_ours");
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
    }),
  );
  it(
    "a payment partly taken back, which its statement leaves out: our side kept says nothing of what was taken back",
    scripted(async (world) => {
      const who = await two(world);
      const shop = await paidShop(world);
      const its = await asked(world, { branchId: shop.branch, variantId: shop.variant });
      world.record(its.say());
      await world.tell(its.say());
      await world.pass(MINUTE);
      await acts(world, its.order).price(15_000);
      await acts(world, its.order).handOver();
      const reversedAt = world.now().epochMicroseconds;
      const back = its.say({ status: "reversed", code: "TAKEN_BACK", amount: 8_000, reversedAt });
      world.record(back);
      await world.tell(back);
      amend(world, today(world), () => []);
      await nextDay(world);
      await world.pass(HOUR);
      await correct(world, who, (await open(world)).id, "keep_ours");
      await world.pass(HOUR);
      expect(await world.payment(its.order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
    }),
  );
  it(
    "a payment whose record says another sum than its statement: its sale waits for that record, which says the same",
    scripted(async (world) => {
      const who = await two(world);
      const shop = await paidShop(world);
      const its = await asked(world, { branchId: shop.branch, variantId: shop.variant });
      world.record(its.say());
      await world.tell(its.say());
      await world.pass(MINUTE);
      await acts(world, its.order).price(15_000);
      await acts(world, its.order).handOver();
      world.record(its.say({ amount: 9_000 }));
      amend(world, today(world), () => []);
      await nextDay(world);
      await world.pass(HOUR);
      const payment = await world.payment(its.order);
      expect(payment).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
      const { id } = await open(world);
      expect(holding(await attachAnswer(world, who.author, id), "keep_ours")).toEqual([
        expect.arrayContaining(["partner_difference"]),
      ]);
      await correct(world, who, id, "keep_ours");
      await world.pass(HOUR);
      expect(await world.payment(its.order)).toMatchObject({ state: "confirmed", trouble: null });
      // Another sum since, and it's in doubt again.
      world.record(its.say({ amount: 8_000 }));
      await world.hint(payment);
      await world.pass(HOUR);
      expect(await world.payment(its.order)).toMatchObject({ state: "to_verify", trouble: "answers_disagree" });
    }),
  );
  it(
    "two refunds of one payment, each answered with another sum: neither waits for the other",
    scripted(async (world) => {
      const who = await two(world);
      const sale = await paid(world);
      world.holdRefunds();
      await sale.price(12_000);
      await sale.end("not_supplied");
      await world.pass(MINUTE);
      const merchant = await world.merchantOf(sale.order);
      const refunds = await world.refunds(sale.payment.debit ?? "");
      expect(refunds.map(({ amount }) => amount)).toEqual([3_000, 12_000]);
      const said = refunds.map((refund) => world.refundMovement(refund, merchant, { amount: refund.amount + 100 }));
      world.recordRefunds(...said);
      for (const each of said) await world.tell(each);
      await world.pass(10 * MINUTE);
      await nextDay(world);
      const found = await differencesOf(world);
      expect(found.map(({ settled }) => settled)).toEqual([false, false]);
      for (const { id } of found) {
        const read = await readDifference(world, who.author, id);
        expect(read).not.toHaveProperty("options_wait_for");
        expect(kinds(read)).toEqual(["keep_ours"]);
      }
      for (const { id } of found) await correct(world, who, id, "keep_ours");
      expect(await states(world, sale.payment.debit)).toEqual([
        ["confirmed", null, 3_000],
        ["confirmed", null, 12_000],
      ]);
    }),
  );
  it(
    "nobody approves one while another refund of the same payment is on its way",
    scripted(async (world) => {
      const who = await two(world);
      const { first, end, payment, order, say } = await refunded(world);
      world.holdRefunds();
      await end("not_supplied");
      await world.pass(MINUTE);
      const [, other = never()] = await world.refunds(payment.debit ?? "");
      const again = world.refundMovement(other, await world.merchantOf(order));
      // The partner refuses the other one, and makes the first twice.
      const second = say({ providerReference: "SIM-REF-AGAIN" });
      world.recordRefunds(first, second, { ...again, status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null });
      await world.tell(second);
      await stated(world, first, second);
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([
        ["confirmed", "mismatch", 3_000],
        ["exception", "refused", 12_000],
      ]);
      const { id } = await open(world);
      await attachAnswer(world, who.author, id);
      const waiting = await proposed(world, who.author, id, "keep_ours");
      expect(await readDifference(world, who.approver, id)).toMatchObject({
        corrections: [{ id: waiting["id"], can_approve: true }],
      });
      // The other one's record is asked again, and doesn't answer: nobody knows before it does.
      world.holdRefunds();
      await world.hint(other, "refund");
      await world.pass(MINUTE);
      const read = await readDifference(world, who.approver, id);
      expect(read).toMatchObject({
        ...{ state: "correction_proposed", options: [], options_wait_for: { kind: "refund", id: other.id } },
        corrections: [{ id: waiting["id"], state: "proposed", can_approve: false }],
      });
      expect(await refusal(deciding(world, who.approver, waiting["id"], "approve"))).toEqual([409, "STATE_CONFLICT"]);
    }),
  );
});

describe("more than was asked, while another payment may pay the order (T35)", () => {
  it(
    "isn't its order's before that one ends",
    scripted(async (world) => {
      const { author } = await two(world);
      const its = await asked(world);
      const failed = its.say({ status: "failed", effectiveAt: null });
      world.record(failed);
      await world.tell(failed);
      await world.pass(10 * MINUTE);
      expect(await world.payment(its.order)).toMatchObject({ state: "failed" });
      // Its buyer pays again, and the first one took more after all.
      await world.start(its.order);
      const [, again] = await world.payments(its.order);
      await world.plays.play("collection", again?.reference ?? "", "never_received");
      const late = its.say({ amount: 16_000 });
      world.record(late);
      await world.tell(late);
      await world.pass(0);
      const [first, second] = await world.payments(its.order);
      expect(first).toMatchObject({ state: "to_verify", trouble: "wrong_amount", taken: 16_000 });
      expect(second).toMatchObject({ debit: null });
      const { id } = await open(world);
      expect(await readDifference(world, author, id)).toMatchObject({ options: [] });
    }),
  );
});

describe("money that came for nothing of ours, which its statement leaves out (T35, T39)", () => {
  it.each<[string, (world: PaymentWorld) => Promise<number>]>([
    [
      "a debit nobody asked for",
      async (world) => {
        const theirs = await world.plays.debitUnasked(null, 9_000);
        await world.pass(MINUTE);
        amend(world, today(world), (lines) => lines.filter((line) => line.providerReference !== theirs));
        return 9_000;
      },
    ],
    [
      "a payment of more than was asked",
      async (world) => {
        const its = await asked(world);
        world.record(its.say({ amount: 16_000 }));
        await world.tell(its.say({ amount: 16_000 }));
        await world.pass(10 * MINUTE);
        amend(world, today(world), () => []);
        return 16_000;
      },
    ],
  ])("%s: once our side is kept, it's still to give back", (_, comes) =>
    scripted(async (world) => {
      const who = await two(world);
      const amount = await comes(world);
      await nextDay(world);
      const missing = await open(world);
      expect(missing).toMatchObject({ kind: "ours_only", ours: amount });
      const read = await attachAnswer(world, who.author, missing.id);
      expect(read).not.toHaveProperty("give_back_xof");
      expect(kinds(read)).toEqual(["keep_ours"]);
      await correct(world, who, missing.id, "keep_ours");
      const { id } = await open(world);
      expect(await readDifference(world, who.author, id)).toMatchObject({ give_back_xof: amount });
      await nextDay(world);
      expect((await open(world)).id).toBe(id);
    })(),
  );
});

describe("money a shop gave back that a message denies (T34, T41; F14)", () => {
  /** Denied `after` it was back and the refund that waited for it left, of which the partner has nothing. */
  const deniedOnceSent = async (world: PaymentWorld, after: number) => {
    const its = await owing(world);
    world.holdRefunds();
    const whole: Movement = {
      ...world.movement(its.debt, its.shop.merchant),
      ...{ kind: "repayment", providerReference: `SIM-RBT-${its.debt.reference}` },
    };
    await world.tell(whole);
    await world.work();
    const { id: refund, reference } = await its.refund();
    world.recordRefund();
    await world.pass(after);
    const reversedAt = world.now().epochMicroseconds;
    await world.tell({ ...whole, status: "reversed", code: "TAKEN_BACK", reversedAt });
    await world.pass(MINUTE);
    const finance = await someone(world, "finance");
    return {
      ...its,
      ...{ refundId: refund, reference },
      sent: () => world.askedBack.filter((question) => question === `send ${reference}`).length,
      read: () => answered(world, finance, "getStudioRefund", `/v1/studio/refunds/${refund}`),
    };
  };
  it(
    "is awaited again by a refund the partner never had, however long, which leaves once more when it's settled as back",
    scripted(async (world) => {
      const who = await two(world);
      const { refundId: refund, reference, sent, read, ...its } = await deniedOnceSent(world, MINUTE);
      for (let days = 0; days < 4; days += 1) {
        await nextDay(world);
        expect(await its.refund()).toMatchObject({ state: "submitted", trouble: null, sends: false });
        expect(await read()).toMatchObject({
          state: "due",
          awaiting_recovery: true,
          late: false,
          next_sending: "kept",
        });
      }
      expect(sent()).toBe(1);
      const { id } = await open(world);
      await correct(world, who, id, "keep_ours");
      await world.work();
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ left: 0 });
      expect(sent()).toBe(2);
      expect(await read()).toMatchObject({ awaiting_recovery: false, sent_at: expect.any(String) as string });
      world.recordRefund(world.refundMovement({ reference, amount: 15_000 }, its.shop.merchant));
      await world.pass(HOUR);
      expect(await its.refund()).toMatchObject({ id: refund, state: "confirmed", trouble: null });
    }),
  );
  it(
    "isn't awaited by one that left twice already, nor by one that a statement may have: they go no more, or not yet",
    scripted(async (world) => {
      const twice = await deniedOnceSent(world, HOUR);
      expect(twice.sent()).toBe(2);
      const going = { state: "in_progress", awaiting_recovery: false };
      expect(await twice.read()).toMatchObject({ ...going, next_sending: "none" });
      const { sent, read, shop } = await deniedOnceSent(world, MINUTE);
      expect(await read()).toMatchObject({ state: "due", awaiting_recovery: true, next_sending: "kept" });
      const unnamed = { reference: null, providerReference: "SIM-RMB-UNNAMED" };
      await stated(world, world.refundMovement({ reference: "", amount: 15_000 }, shop.merchant, unnamed));
      expect(await read()).toMatchObject({ ...going, next_sending: "kept", difference: { resolved: false } });
      expect(sent()).toBe(1);
    }),
  );
  it(
    "is back once two people settled that it is: the refund that waited for it leaves; another word denies it again",
    scripted(async (world) => {
      const who = await two(world);
      const its = await owing(world);
      const back = (providerReference: string, amount: number): Movement => ({
        ...world.movement(its.debt, its.shop.merchant, { amount }),
        ...{ kind: "repayment", providerReference },
      });
      const told = async (movement: Movement) => {
        await world.tell(movement);
        await world.work();
        world.clock.advance(MINUTE);
      };
      await nextDay(world);
      const taken = { status: "reversed", code: "TAKEN_BACK", reversedAt: world.now().epochMicroseconds } as const;
      const [part, rest] = [back("SIM-RBT-PART", 4_000), back("SIM-RBT-REST", 11_000)];
      // Both counted, the first denied before the refund that waits for all of it could leave.
      for (const said of [part, { ...part, ...taken }, rest]) await told(said);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ back: 15_000, left: 4_000 });
      expect(await its.refund()).toMatchObject({ state: "due" });
      amend(world, today(world), (lines) => [
        ...lines,
        {
          ...{ kind: "repayment", direction: "in", currency: "XOF", amount: 11_000, reference: rest.reference },
          ...{
            merchant: rest.merchant,
            providerReference: rest.providerReference,
            effectiveAt: rest.effectiveAt ?? 0n,
          },
        },
      ]);
      await nextDay(world);
      const { id } = await open(world);
      const read = await attachAnswer(world, who.author, id);
      expect(read).toMatchObject({ movement: "shop_return", kind: "ours_only", ours: { amount_xof: 4_000 } });
      expect(kinds(read)).toEqual(["keep_ours"]);
      world.holdRefunds();
      await correct(world, who, id, "keep_ours");
      await world.pass(MINUTE);
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ left: 0 });
      expect(await its.refund()).toMatchObject({ state: "submitted", amount: 15_000 });
      const [ended] = await world.sql<{ state: string }[]>`
        SELECT state FROM app.support_case WHERE id = ${its.debt.follows}`;
      expect(ended).toEqual({ state: "resolved" });
      // The same said again changes nothing. Something else does.
      await told({ ...part, ...taken });
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ left: 0 });
      await told({ ...part, amount: 3_000 });
      expect(await debtOf(world, its.payment.debit)).toMatchObject({ left: 4_000 });
    }),
  );
});
