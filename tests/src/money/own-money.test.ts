// What Mon Bro puts at the partner itself, for the losses and the partner's fees that it bears (spec §15, §16; S11, S12;
// F13; T1, T9, T34, T38, T40, T42, T43; FQ127, FQ128, FQ149; docs/plans/stage-4-own-money.md): when two people may say that
// some money that came in is Mon Bro's own, how much it has still to put, and the sale that waits for it. Each answer is
// checked against the contract. ../db/corrections.test.ts has what the database refuses, whatever the server does.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { deciding as decidingCase, previewed, studioCase, studioStep } from "../support/money-cases.ts";
import { answeredCase } from "../support/paid-cases.ts";
import {
  moneyOf,
  offeredOn,
  recoveryOf,
  saleAt,
  settledOn,
  support,
  takenBackOnStatement,
} from "../support/recovery-cases.ts";
import { answered, people, refusal, someone, type Json } from "./asks.ts";
import {
  attachAnswer,
  comes,
  correct,
  holding,
  journal,
  kinds,
  leaves,
  lineOf,
  offered,
  open,
  proposed,
  proposing,
  putIn,
  readDifference,
  refunded,
  stated,
  two,
} from "./correction-world.ts";
import { removeOrders } from "./orders.ts";
import { HOUR, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import { HELD_FOR, onlyPayout, payoutsOf, prepare, sendNow } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { amend, changes, compared, differencesOf, holdBack, nextDay, today } from "./statement-world.ts";

const sql = appSql(10);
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
/** Where what the partner answers of a refund is what a test wrote. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);
/** Past a sale's wait, at an hour of the day when payouts are prepared. */
const PAYABLE = HELD_FOR + 6 * HOUR;
/** What may be said of money that came in for nothing of ours, once nothing else may explain it: its proof says which. */
const EITHER = ["keep_ours", "own_money"];

/** What Studio says that Mon Bro has to put there now, on S12's first page, which « À traiter » says too. */
async function toCover(world: PaymentWorld): Promise<unknown> {
  const page = await answered(world, await someone(world, "finance"), "listStudioStatements", "/v1/studio/statements");
  const work = await answered(world, await someone(world, "admin"), "getStudioOverview", "/v1/studio/overview");
  expect((work["finance"] as Json)["to_cover_xof"]).toBe(page["to_cover_xof"]);
  return page["to_cover_xof"];
}
/** A sale whose payment the partner took back, once two people have said that Mon Bro bears it. */
async function lost(world: PaymentWorld, ...sale: [xof?: number, handedOver?: boolean]) {
  const its = await saleAt(world, ...sale);
  await takenBackOnStatement(world, its.payment);
  const caseId = await recoveryOf(world, its.author, its.payment.id);
  const effect = (await offeredOn(world, its.author, caseId))["loss"] as Json;
  await settledOn(world, its, caseId, "loss");
  return { ...its, caseId, effect };
}
/**
 * A payment of 15 000 that the partner has as money of nobody's: two people keep our side of it. The difference about the
 * money it says came for nothing.
 */
async function mislabelled(world: PaymentWorld, who: { readonly author: string; readonly approver: string }) {
  await paid(world);
  amend(world, today(world), (lines) => {
    const { providerReference: its } = lineOf(lines, "collection");
    return lines.filter(({ providerReference }) => providerReference !== its);
  });
  const reference = comes(world, 15_000);
  await nextDay(world);
  const found = (await differencesOf(world)).filter(({ settled }) => !settled);
  expect(found.map(({ movement, kind }) => [movement, kind]).sort()).toEqual([
    ["other", "partner_only"],
    ["payment", "ours_only"],
  ]);
  const [came, ours] = ["other", "payment"].map((its) => found.find(({ movement }) => movement === its)?.id ?? "");
  // While that's open, nothing may be said of it: neither that it's Mon Bro's, nor, for good, that our books have it.
  const read = await readDifference(world, who.author, came ?? "");
  expect(kinds(read)).toEqual([]);
  await attachAnswer(world, who.author, came ?? "");
  expect(await refusal(proposing(world, who.author, came ?? "", "keep_ours", 2))).toEqual([409, "STATE_CONFLICT"]);
  await correct(world, who, ours ?? "", "keep_ours");
  return { id: came ?? "", reference };
}
/** How a payment's sale reads on that payment's page. */
const shareOf = async (world: PaymentWorld, who: string, paymentId: string) =>
  ((await answered(world, who, "getStudioPayment", `/v1/studio/payments/${paymentId}`))["order"] as { share: Json })
    .share;
const frees = (effect: Json) => (effect["frees"] as { still_held_by: string[] }[]).map((sale) => sale.still_held_by);
const HELD = { state: "held", reasons: ["loss_to_cover"] };

describe("money that came in, as Mon Bro's own (S12; F13; FQ127; T34, T38, T40, T43)", () => {
  it.each([
    ["on a line of the partner's", (world: PaymentWorld) => comes(world, 1_700)],
    [
      "with no line",
      (world: PaymentWorld) => {
        changes(world, today(world, 1), 1_700);
      },
    ],
  ])("%s: all of it, on a proof, by two people, and it's settled for good", (_, came) =>
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      await nextDay(world);
      came(world);
      await nextDay(world);
      await nextDay(world);
      const { id } = await open(world);
      const read = await readDifference(world, who.author, id);
      expect(offered(read)["own_money"]).toMatchObject({
        ...{ amount_xof: 1_700, refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 0, lost_xof: 0, left_xof: 0 },
        ...{ frees: [], needs_proof: true },
      });
      // Without what shows where it came from, nothing is said of it; nor of what it may be, by finance alone.
      expect(await refusal(proposing(world, who.author, id, "own_money", read["version"]))).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
      expect(await refusal(proposing(world, await someone(world, "support"), id, "own_money", 1))).toEqual([
        403,
        "FORBIDDEN",
      ]);
      expect(await correct(world, who, id, "own_money")).toMatchObject({ kind: "own_money", state: "approved" });
      expect(await readDifference(world, who.author, id)).toMatchObject({ state: "settled", options: [] });
      expect(await journal(world, null)).toEqual(["own_money_in 1700"]);
      // The two agree from then on, and it's never found again.
      await nextDay(world);
      await nextDay(world);
      const { theirs, ours } = (await compared(world, today(world, -1))) ?? {};
      expect(ours).toBe(theirs);
      expect((await differencesOf(world)).filter(({ settled }) => !settled)).toEqual([]);
      // Nothing was lost: nothing is to cover, and what's over waits for what comes next.
      expect(await toCover(world)).toBeUndefined();
    })(),
  );
  it(
    "not while the partner lacks a payment, which may be that very money; once our side of it is kept, its proof says which",
    trial(async (world) => {
      const who = await two(world);
      const { id } = await mislabelled(world, who);
      const now = async () => kinds(await readDifference(world, who.author, id));
      expect(await now()).toEqual(EITHER);
      expect(await journal(world, null)).toEqual([]);
      // What Mon Bro puts in beside it is its own all the same.
      await putIn(world, who, 20_000);
      expect(await now()).toEqual(EITHER);
      // Two people say that our books have that one already: it moves nothing, and is never found again.
      await correct(world, who, id, "keep_ours");
      expect(await readDifference(world, who.author, id)).toMatchObject({ state: "settled", options: [] });
      await nextDay(world);
      expect((await differencesOf(world)).filter(({ settled }) => !settled)).toEqual([]);
      // Nor does the payment it was hold back what Mon Bro puts in later.
      await putIn(world, who, 5_000);
      expect(await journal(world, null)).toEqual(["own_money_in 20000", "own_money_in 5000"]);
    }),
  );
  it(
    "nor is money that left, when a payment is taken back in two sums: nobody says that it's Mon Bro's",
    scripted(async (world) => {
      const who = await two(world);
      const { order } = await paid(world);
      const { theirs: said } = await world.payment(order);
      await nextDay(world);
      for (const xof of [9_000, 6_000]) leaves(world, xof, said ?? "", "reversal");
      await nextDay(world);
      const read = await readDifference(world, who.author, (await open(world)).id);
      expect(read).toMatchObject({ movement: "taken_back", partner: { direction: "out" }, options: [] });
    }),
  );
  it(
    "nor is it lost when the partner, whose mistake it was and our side kept, takes it out again: the same sum, once",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      comes(world, 5_000);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      const gone = async (xof: number) => {
        leaves(world, xof);
        await nextDay(world);
        const { id } = await open(world);
        return { id, may: kinds(await readDifference(world, who.author, id)) };
      };
      // Less than that money, or more, isn't it.
      for (const xof of [200, 5_500]) {
        const fee = await gone(xof);
        expect(fee.may).toEqual(["keep_ours", "loss", "partner_fee"]);
        await correct(world, who, fee.id, "partner_fee");
      }
      const back = await gone(5_000);
      expect(back.may).toEqual(["keep_ours"]);
      await correct(world, who, back.id, "keep_ours");
      const { theirs, ours } = (await compared(world, today(world, -1))) ?? {};
      expect(ours).toBe(theirs);
      // As much that leaves once more is no longer that money.
      expect((await gone(5_000)).may).toEqual(["keep_ours", "loss", "partner_fee"]);
      expect(await toCover(world)).toBe(5_700);
    }),
  );
  it(
    "nor when it's a refund of that day, which the partner put on a line of nobody's and our side of which was kept",
    scripted(async (world) => {
      const who = await two(world);
      await refunded(world);
      leaves(world, 3_000);
      await nextDay(world);
      const found = await differencesOf(world);
      const [refund, line] = ["refund", "other"].map((its) => found.find(({ movement }) => movement === its)?.id ?? "");
      expect(found.length).toBe(2);
      await correct(world, who, refund ?? "", "keep_ours");
      expect(kinds(await readDifference(world, who.author, line ?? ""))).toEqual(["keep_ours"]);
    }),
  );
  it(
    "nor what the partner says a shop gave back, of no debt we know: it's settled as what it is",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      comes(world, 2_000, undefined, "repayment");
      await nextDay(world);
      const { id } = await open(world);
      expect(await readDifference(world, who.author, id)).toMatchObject({ movement: "shop_return", options: [] });
    }),
  );
  it(
    "nor before the statement of each day until then is here and compared: it may explain some of it",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      await nextDay(world);
      const release = holdBack(world, today(world));
      await nextDay(world);
      comes(world, 900);
      await nextDay(world);
      const { id } = await open(world);
      expect(await readDifference(world, who.author, id)).toMatchObject({ movement: "other" });
      expect(kinds(await readDifference(world, who.author, id))).toEqual([]);
      release();
      await nextDay(world);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(EITHER);
      await attachAnswer(world, who.author, id);
      await proposed(world, who.author, id, "own_money");
    }),
  );
  it(
    "whatever else left for nothing: a fee nobody has settled yet doesn't hold it back",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      await world.plays.withdraw(300);
      await nextDay(world);
      const fee = await open(world);
      comes(world, 300);
      await nextDay(world);
      const came = (await differencesOf(world)).find(({ theirs, id }) => id !== fee.id && theirs === 300);
      expect(kinds(await readDifference(world, who.author, came?.id ?? ""))).toEqual(EITHER);
      await correct(world, who, came?.id ?? "", "own_money");
      expect(kinds(await readDifference(world, who.author, fee.id))).toEqual(["keep_ours", "loss", "partner_fee"]);
      expect(await toCover(world)).toBeUndefined();
      await correct(world, who, fee.id, "partner_fee");
      expect(await journal(world, null)).toEqual(["own_money_in 300", "partner_fee 300"]);
      expect(await toCover(world)).toBeUndefined();
    }),
  );
  it.each([
    [
      "a fee we don't accept",
      (world: PaymentWorld) => {
        leaves(world, 500);
      },
      -500,
    ],
    [
      "money gone with no line, which the partner has to put back",
      (world: PaymentWorld) => {
        changes(world, today(world, 1), -5_000);
      },
      -5_000,
    ],
    [
      "money more with no line, which is the partner's",
      (world: PaymentWorld) => {
        changes(world, today(world, 1), 5_000);
      },
      5_000,
    ],
  ])("whatever two people kept as ours: %s", (_, apart, gap) =>
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      await nextDay(world);
      apart(world);
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      await putIn(world, who, 2_000);
      const { theirs, ours } = (await compared(world, today(world, -1))) ?? {};
      expect([theirs, ours]).toEqual([15_000 + gap + 2_000, 15_000]);
      expect(await journal(world, null)).toEqual(["own_money_in 2000"]);
      // Nor does it hide a payment that the partner lacks: nobody says of money that came then that it's Mon Bro's.
      await mislabelled(world, who);
    })(),
  );
  it(
    "what the partner then takes out under the same reference left for nothing of ours, all of it",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      const reference = comes(world, 1_000);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "own_money");
      leaves(world, 1_400, reference);
      await nextDay(world);
      const { id } = await open(world);
      expect(await readDifference(world, who.author, id)).toMatchObject({
        ...{ kind: "partner_only", gap_xof: -1_400, partner: { direction: "out", amount_xof: 1_400 } },
      });
      await correct(world, who, id, "loss");
      await nextDay(world);
      const { theirs, ours } = (await compared(world, today(world, -1))) ?? {};
      expect(ours).toBe(theirs);
      expect(await toCover(world)).toBe(400);
    }),
  );
  it(
    "more that comes later under the same reference opens a difference about the rest, and isn't Mon Bro's by itself",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      const reference = comes(world, 1_000);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "own_money");
      comes(world, 400, reference);
      // However much more than our books the partner holds by something else.
      comes(world, 5_000);
      await nextDay(world);
      const more = (await differencesOf(world)).find(({ kind }) => kind === "amount");
      const read = await readDifference(world, who.author, more?.id ?? "");
      expect(read).toMatchObject({ kind: "amount", gap_xof: 400, partner: { direction: "in", amount_xof: 1_400 } });
      expect(kinds(read)).toEqual(["keep_ours"]);
    }),
  );
});

describe("what Mon Bro has still to put, and the sale that waits for it (FQ128, FQ149; T38, T42)", () => {
  it(
    "its shop is paid once the money is there, and not from another buyer's; Studio says how much, and the shop only that it waits",
    trial(async (world) => {
      const its = await lost(world, 10_000);
      const { payment, shop, author, owner, order } = its;
      // What the loss frees is said to wait, before it's approved; then it does. All 15 000 left, though 5 000 of them had
      // gone back to the buyer before: the account is short of what others are owed too.
      expect(frees(its.effect)).toEqual([["loss_to_cover"]]);
      expect(await toCover(world)).toBe(15_000);
      expect(await shareOf(world, author, payment.id)).toMatchObject(HELD);
      await world.pass(PAYABLE);
      await prepare(world);
      expect(await payoutsOf(world, shop)).toEqual([]);
      const held = await answered(world, author, "listStudioHeldSales", "/v1/studio/held-sales?state=held");
      const [row] = (held["items"] as Json[]).filter((each) => each["sale_id"] === order);
      expect(row).toMatchObject({ amount_xof: 10_000, holds: [{ reason: "loss_to_cover" }] });
      expect((row?.["holds"] as Json[])[0]).not.toHaveProperty("followed_in");
      const blocked = await answered(
        ...([world, owner, "listBranchBlockedSales", `/v1/branches/${shop.branch}/blocked-sales`] as const),
      );
      expect(blocked["items"]).toMatchObject([{ amount_xof: 10_000, reasons: ["partner_difference"] }]);
      // One franc short, and it waits.
      await putIn(world, its, 14_999);
      expect(await toCover(world)).toBe(1);
      expect(await shareOf(world, author, payment.id)).toMatchObject(HELD);
      await putIn(world, its, 1);
      expect(await toCover(world)).toBeUndefined();
      expect(await shareOf(world, author, payment.id)).toMatchObject({ state: "payable", reasons: [] });
      await world.pass(6 * HOUR);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      expect(payout).toMatchObject({ pays: [order] });
      await sendNow(world, author, [payout.id]);
      await world.pass(HOUR);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", amount: 10_000 });
      expect(await shareOf(world, author, payment.id)).toMatchObject({ state: "paid" });
    }),
  );
  it(
    "a dispute of that sale is decided meanwhile, and support reads that the partner's money is being settled, no more",
    trial(async (world) => {
      const its = await saleAt(world);
      const { caseId } = await answeredCase(world, { ...its, admin: its.approver });
      await takenBackOnStatement(world, its.payment);
      const recovery = await recoveryOf(world, its.author, its.payment.id);
      await settledOn(world, its, recovery, "loss");
      const helper = await support(world);
      const reasons = async (who: string, id: string) =>
        ((await studioCase(world, who, id))["money"] as { order: { share: Json } }).order.share["reasons"];
      for (const id of [caseId, recovery]) {
        expect(JSON.stringify(await studioCase(world, helper, id))).not.toContain("loss_to_cover");
        expect(await reasons(helper, id)).toEqual(["dispute", "partner_difference"]);
        expect(await reasons(its.author, id)).toEqual(["dispute", "loss_to_cover"]);
      }
      const preview = await previewed(world, its.approver, caseId);
      expect(preview["ends"]).toMatchObject([
        { decision: "supplied_as_agreed", still_held_by: ["loss_to_cover"] },
        { decision: "given_back", still_held_by: [] },
      ]);
      await studioStep(world, its.approver, caseId, "decision", decidingCase(preview, "supplied_as_agreed"));
      expect(await shareOf(world, its.author, its.payment.id)).toMatchObject(HELD);
    }),
  );
  it(
    "what was put in ahead covers what's lost next, which frees its sale at once",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      await nextDay(world);
      await putIn(world, who, 15_000);
      const its = await lost(world);
      expect(frees(its.effect)).toEqual([[]]);
      expect(await toCover(world)).toBeUndefined();
      await world.pass(PAYABLE);
      expect(await shareOf(world, its.author, its.payment.id)).toMatchObject({ state: "payable" });
    }),
  );
  it(
    "as much as the partner took before, when our side of that was kept: Mon Bro's own all the same, and its sale is paid",
    trial(async (world) => {
      const who = await two(world);
      await paid(world);
      await nextDay(world);
      leaves(world, 15_000);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      const its = await lost(world);
      expect(await toCover(world)).toBe(15_000);
      comes(world, 15_000);
      await nextDay(world);
      // It may also be the partner, which puts back what it took: its proof says which.
      const { id } = await open(world);
      expect(kinds(await readDifference(world, its.author, id))).toEqual(EITHER);
      await correct(world, its, id, "own_money");
      expect(await toCover(world)).toBeUndefined();
      expect(await shareOf(world, its.author, its.payment.id)).toMatchObject({ reasons: [] });
    }),
  );
  it(
    "nor is it closed too early as ours: while a payment is missing there nothing is said of it, then it covers the loss",
    trial(async (world) => {
      const its = await lost(world);
      const { id } = await mislabelled(world, its);
      expect(await toCover(world)).toBe(15_000);
      expect(kinds(await readDifference(world, its.author, id))).toEqual(EITHER);
      await correct(world, its, id, "own_money");
      expect(await toCover(world)).toBeUndefined();
      expect(await shareOf(world, its.author, its.payment.id)).toMatchObject({ reasons: [] });
    }),
  );
  it(
    "the oldest first, a fee too; and a fee alone holds nobody's payment",
    trial(async (world) => {
      const who = await two(world);
      const other = await saleAt(world);
      await world.plays.withdraw(500);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "partner_fee");
      expect(await toCover(world)).toBe(500);
      const first = await lost(world);
      const second = await lost(world);
      expect(await toCover(world)).toBe(30_500);
      await world.pass(PAYABLE);
      const now = async () =>
        Promise.all(
          [first, second, other].map(async ({ payment }) => (await shareOf(world, who.author, payment.id))["state"]),
        );
      expect(await now()).toEqual(["held", "held", "payable"]);
      // The fee takes 500 of it: the first sale is 500 short.
      await putIn(world, who, 15_000);
      expect(await now()).toEqual(["held", "held", "payable"]);
      await putIn(world, who, 500);
      expect(await now()).toEqual(["payable", "held", "payable"]);
      expect(await toCover(world)).toBe(15_000);
      await putIn(world, who, 15_000);
      expect(await now()).toEqual(["payable", "payable", "payable"]);
    }),
  );
  it.each([
    ["its own sale waits, and no other", 0, ["loss_to_cover"], 700],
    ["it doesn't wait for what was put in ahead", 700, [], undefined],
  ])("a refund the partner made too large, once Mon Bro bears it: %s", (_, ahead, waits, left) =>
    scripted(async (world) => {
      const who = await two(world);
      const sale = await refunded(world);
      const extra = sale.say({ providerReference: "SIM-REF-PLUS", amount: 700 });
      world.recordRefund(sale.first, extra);
      await stated(world, sale.first, extra);
      const found = await open(world);
      if (ahead > 0) await putIn(world, who, ahead);
      // Its shop isn't approved either, which holds it whatever comes of this one.
      const shops = ["account_not_verified", "shop_restricted"];
      const read = await readDifference(world, who.author, found.id);
      expect(holding(read, "loss")).toEqual([[...waits, ...shops]]);
      expect(holding(read, "partner_fee")).toEqual([shops]);
      await correct(world, who, found.id, "loss");
      expect((await shareOf(world, who.author, sale.payment.id))["reasons"]).toEqual(waits);
      expect(await toCover(world)).toBe(left);
    })(),
  );
  it.each([
    ["all of it", 15_000, "withdrawal"],
    ["one franc of it", 1, "withdrawal"],
    ["all of it, as a payment it took back", 15_000, "reversal"],
  ] as const)("what the partner takes out again counts no more: %s, and the sale waits again", (_, out, line) =>
    (line === "reversal" ? scripted : trial)(async (world) => {
      const its = await lost(world);
      const reference = comes(world, 15_000);
      await nextDay(world);
      await correct(world, its, (await open(world)).id, "own_money");
      expect(await toCover(world)).toBeUndefined();
      leaves(world, out, reference, line);
      await nextDay(world);
      expect(await toCover(world)).toBe(out);
      await world.pass(PAYABLE);
      expect(await shareOf(world, its.author, its.payment.id)).toMatchObject(HELD);
      await prepare(world);
      expect(await payoutsOf(world, its.shop)).toEqual([]);
      // Put there again, it's named as before, whether or not two people have settled what went out.
      const gone = await open(world);
      const settle = () => correct(world, its, gone.id, "keep_ours");
      // But a payment that it says it took back, and never said it had, is settled first: that may be the money that comes.
      if (line === "reversal") await settle();
      await putIn(world, its, out);
      expect(await toCover(world)).toBeUndefined();
      if (line === "withdrawal") await settle();
      expect(await toCover(world)).toBeUndefined();
      expect(await shareOf(world, its.author, its.payment.id)).toMatchObject({ state: "payable" });
      // Nor does it hold back what comes after.
      await putIn(world, its, 15_000);
      expect(await journal(world, null)).toEqual([
        "own_money_in 15000",
        `own_money_in ${String(out)}`,
        "own_money_in 15000",
      ]);
    })(),
  );
  it(
    "a statement says what was still to put that day, and later money doesn't rewrite it",
    trial(async (world) => {
      const its = await lost(world);
      await nextDay(world);
      const day = today(world, -1);
      const dayRead = async () => {
        const list = await answered(world, its.author, "listStudioStatements", "/v1/studio/statements?limit=50");
        const [one] = (list["items"] as Json[]).filter((each) => each["day"] === day);
        return answered(world, its.author, "getStudioStatement", `/v1/studio/statements/${String(one?.["id"])}`);
      };
      expect(await dayRead()).toMatchObject({ to_cover_xof: 15_000 });
      await putIn(world, its, 15_000);
      expect(await dayRead()).toMatchObject({ to_cover_xof: 15_000 });
      expect(await toCover(world)).toBeUndefined();
      expect((await moneyOf(world, its.author, its.caseId))["corrections"]).toMatchObject([{ state: "approved" }]);
      // Nor does what Mon Bro bears later.
      await world.plays.charge(300);
      await nextDay(world);
      await correct(world, its, (await open(world)).id, "partner_fee");
      expect(await toCover(world)).toBe(300);
      expect(await dayRead()).toMatchObject({ to_cover_xof: 15_000 });
    }),
  );
});
