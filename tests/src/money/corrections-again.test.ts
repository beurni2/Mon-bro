// The partner says something else after two people corrected our accounts, or says it in another order (spec §16; S12; F12,
// F13; T34, T39 to T43; FQ127; docs/plans/stage-4-corrections.md section 3): what they settled stays settled and nothing
// else does, and only what its statements have, and its last word doesn't deny, is written off.
import {
  ensurePayouts,
  PartnerUnreachable,
  PartnerUnreadable,
  saleMoney,
  type Movement,
  type StatementLine,
} from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { answered, people, type Json } from "./asks.ts";
import {
  attachAnswer,
  correct,
  holding,
  kinds,
  lineFor,
  never,
  open,
  readDifference,
  refunded,
  refundOf,
  stated,
  states,
  two,
} from "./correction-world.ts";
import { removeOrders } from "./orders.ts";
import { asked, DAY, HOUR, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  prepare,
  recordPayout,
  sendNow,
  sold,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { amend, differencesOf, holdBack, nextDay, today } from "./statement-world.ts";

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
const now = (world: PaymentWorld) => world.now().epochMicroseconds;
const settled = async (world: PaymentWorld) => (await differencesOf(world)).map((its) => its.settled);
/** What it says once the money didn't leave after all, or came back. */
const failed = (its: Movement): Movement => ({ ...its, status: "failed", code: "ACCOUNT_CLOSED", effectiveAt: null });
const cameBack = (world: PaymentWorld, its: Movement): Movement => ({
  ...its,
  ...{ status: "reversed", code: "TAKEN_BACK", reversedAt: now(world) },
});
/** Both its record and a message say so. */
async function says(world: PaymentWorld, movement: Movement, ...others: Movement[]) {
  world.recordRefund(...others, movement);
  await world.tell(movement);
  await world.pass(HOUR);
}
/** The last word that a refund keeps of it as a whole. */
async function lastWord({ sql: db }: PaymentWorld, id: string) {
  const [row = never()] = await db<{ partner_status: string }[]>`
    SELECT partner_status FROM app.refund WHERE id = ${id}`;
  return row;
}

describe("our side kept, then a statement that has what only a message had (FQ127)", () => {
  it(
    "opens again once: it may be written off by then, and our side kept again is the end of it",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, refund, payment } = await refunded(world);
      const extra = say({ providerReference: "SIM-REF-PLUS", amount: 700 });
      world.recordRefund(first, extra);
      await world.tell(extra);
      await stated(world, first);
      await world.pass(HOUR);
      await correct(world, who, (await open(world)).id, "keep_ours");
      await stated(world, { ...extra, effectiveAt: now(world) });
      const { id } = await open(world);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours", "loss", "partner_fee"]);
      await correct(world, who, id, "keep_ours");
      await world.hint(refund, "refund");
      await nextDay(world);
      expect(await settled(world)).toEqual([true, true]);
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
    }),
  );
  it(
    "opens again whichever of two refunds its statements have last",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first } = await refunded(world);
      const second = say({ providerReference: "SIM-REF-AGAIN" });
      world.recordRefund(first, second);
      await world.tell(second);
      await stated(world, second);
      await world.pass(HOUR);
      // The first isn't there yet: the second may be that very money.
      const before = await differencesOf(world);
      expect(before.map(({ kind }) => kind).sort()).toEqual(["ours_only", "partner_only"]);
      for (const { id } of before) expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
      await correct(world, who, before.find(({ kind }) => kind === "partner_only")?.id ?? never(), "keep_ours");
      await stated(world, { ...first, effectiveAt: now(world) });
      const { id, kind, times } = await open(world);
      expect([kind, times]).toEqual(["twice", 2]);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours", "loss"]);
    }),
  );
  it(
    "a payout it refused and then has as made: its sale is freed by our side kept, though nothing else is ever offered",
    scripted(async (world) => {
      await ensurePayouts(world);
      const who = await two(world);
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR + DAY / 2);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      world.script.payout = { movements: [], declined: "NOT_ACCEPTED", raw: "x" };
      await sendNow(world, who.approver, [payout.id]);
      await world.pass(HOUR);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "refused" });
      const made = payoutMovement(world, await onlyPayout(world, shop), shop.merchant);
      recordPayout(world, made);
      await world.tell(made);
      await world.pass(HOUR);
      await nextDay(world);
      await world.pass(HOUR);
      const { id } = await open(world);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
      await correct(world, who, id, "keep_ours");
      // A statement has it since: there's still nothing else to do, so nobody is asked again.
      await stated(world, { ...made, effectiveAt: now(world) });
      await world.pass(HOUR);
      expect(await settled(world)).toEqual([true]);
      const share = await world.sql.begin((tx) => saleMoney(tx, sale.order, world.now()));
      expect(share.own_holds).toEqual([]);
    }),
  );
});

describe("our own refund or payout, that its last word denies (T34)", () => {
  it.each([
    ["came back since: it's to verify", cameBack, "mismatch"],
    [
      "never left, as it said when two people settled that it did: it stands",
      (_: PaymentWorld, its: Movement) => failed(its),
      null,
    ],
  ] as const)("a refund its statement lacks, kept, that %s", (_, then, trouble) =>
    scripted(async (world) => {
      const who = await two(world);
      const { first, payment } = await refunded(world);
      amend(world, today(world), (lines) => lines.filter((line) => line.kind !== "refund"));
      await nextDay(world);
      await world.pass(HOUR);
      await correct(world, who, (await open(world)).id, "keep_ours");
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
      await says(world, then(world, first));
      await nextDay(world);
      expect(await states(world, payment.debit)).toEqual([["confirmed", trouble, 3_000]]);
    })(),
  );
  it(
    "a payout the same: once its money came back, it's to verify",
    scripted(async (world) => {
      await ensurePayouts(world);
      const who = await two(world);
      const shop = await paidShop(world);
      await sold(world, shop);
      await world.pass(HELD_FOR + DAY / 2);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      world.script.payout = new PartnerUnreachable("nothing yet");
      await sendNow(world, who.approver, [payout.id]);
      await world.work();
      const made = payoutMovement(world, await onlyPayout(world, shop), shop.merchant);
      recordPayout(world, made);
      await world.tell(made);
      await world.pass(HOUR);
      await nextDay(world);
      await world.pass(HOUR);
      await correct(world, who, (await open(world)).id, "keep_ours");
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", trouble: null });
      const gone = cameBack(world, made);
      recordPayout(world, gone);
      await world.tell(gone);
      await world.pass(HOUR);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", trouble: "mismatch" });
    }),
  );
  it.each([
    ["came back", cameBack],
    ["failed", (_: PaymentWorld, its: Movement) => failed(its)],
  ] as const)("a refund beside which 700 were settled, that %s before the statement of its day", (_, then) =>
    scripted(async (world) => {
      const who = await two(world);
      const sale = await paid(world);
      world.holdRefunds();
      await sale.price(12_000);
      await world.pass(MINUTE);
      const [refund = never()] = await world.refunds(sale.payment.debit ?? "");
      const merchant = await world.merchantOf(sale.order);
      const say = (over: Partial<Movement> = {}) => world.refundMovement(refund, merchant, over);
      const extra = say({ providerReference: "SIM-REF-PLUS", amount: 700 });
      world.recordRefund(extra);
      await stated(world, extra);
      await world.pass(HOUR);
      const first = say();
      await says(world, first, extra);
      const { id } = await open(world);
      // They may be that refund, under another reference, until a statement has it.
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
      await correct(world, who, id, "keep_ours");
      expect(await states(world, sale.payment.debit)).toEqual([["confirmed", null, 3_000]]);
      await says(world, then(world, first), extra);
      expect(await states(world, sale.payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
      // Its statement has it: the last word still says otherwise.
      await stated(world, first);
      await world.pass(HOUR);
      expect(await states(world, sale.payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
    })(),
  );
});

describe("what's written off is lost for certain (T34, T39)", () => {
  it(
    "our refund missing under its own reference, and there under another: the other isn't lost, whatever is settled",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment } = await refunded(world);
      const real = say({ providerReference: "SIM-REF-REAL" });
      await says(world, real, failed(first));
      await stated(world, real);
      await world.pass(HOUR);
      const found = await differencesOf(world);
      expect(found.map(({ kind }) => kind).sort()).toEqual(["ours_only", "partner_only"]);
      const of = (kind: string) => found.find((its) => its.kind === kind)?.id ?? never();
      expect(kinds(await readDifference(world, who.author, of("partner_only")))).toEqual(["keep_ours"]);
      // The partner wrote that it made the first one too, and no statement has it: the other may still be that money.
      await correct(world, who, of("ours_only"), "keep_ours");
      expect(kinds(await readDifference(world, who.author, of("partner_only")))).toEqual(["keep_ours"]);
      await correct(world, who, of("partner_only"), "keep_ours");
      expect(await world.money(payment)).toMatchObject({ partner_clearing: 12_000 });
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
    }),
  );
  it(
    "a refund of nobody's that its statement has, and its last word denies: our side kept alone, until it says it again",
    scripted(async (world) => {
      const { author } = await two(world);
      const { say, first } = await refunded(world);
      const nobody = { ...say({ providerReference: "SIM-REF-X", amount: 900 }), reference: "Z9Z9-Z9Z9" };
      await stated(world, first, nobody);
      const { id } = await open(world);
      const offers = async () => kinds(await readDifference(world, author, id));
      expect(await offers()).toEqual(["keep_ours", "loss", "partner_fee"]);
      for (const denied of [failed(nobody), cameBack(world, nobody)]) {
        await world.tell(denied);
        await world.pass(HOUR);
        expect(await offers()).toEqual(["keep_ours"]);
      }
      await world.tell(nobody);
      await world.pass(HOUR);
      expect(await offers()).toEqual(["keep_ours", "loss", "partner_fee"]);
    }),
  );
  it(
    "a third movement its word denies, of another sum: our side kept of the second says nothing of it",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment } = await refunded(world);
      const second = say({ providerReference: "SIM-REF-AGAIN" });
      const third = say({ providerReference: "SIM-REF-THIRD", amount: 700 });
      world.recordRefund(first, second, failed(third));
      await world.tell(second);
      await stated(world, first, second, third);
      await world.pass(HOUR);
      const twice = (await differencesOf(world)).find(({ kind }) => kind === "twice")?.id ?? never();
      const read = await attachAnswer(world, who.author, twice);
      expect(holding(read, "keep_ours")).toEqual([expect.arrayContaining(["partner_difference"])]);
      await correct(world, who, twice, "keep_ours");
      const { id, theirs } = await open(world);
      expect(theirs).toBe(700);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
      await correct(world, who, id, "keep_ours");
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
    }),
  );
  it(
    "a second refund while another of the same payment is still owed: its buyer may have a part of it, so it isn't lost",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, end, payment } = await refunded(world);
      const second = say({ providerReference: "SIM-REF-AGAIN" });
      world.recordRefund(first, second);
      await world.tell(second);
      await stated(world, first, second);
      await world.pass(HOUR);
      const { id } = await open(world);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours", "loss"]);
      // The order ends: the rest is owed back, and waits for this difference.
      await end("not_supplied");
      expect((await world.refunds(payment.debit ?? "")).map(({ state }) => state)).toEqual(["confirmed", "due"]);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
    }),
  );
});

describe("our own movement, which its statements don't have, or not whole (T34, T40)", () => {
  it(
    "is a difference once the statement of its day is here, whatever was corrected beside it before",
    scripted(async (world) => {
      const who = await two(world);
      const sale = await paid(world);
      world.holdRefunds();
      await sale.price(12_000);
      await world.pass(MINUTE);
      const [refund = never()] = await world.refunds(sale.payment.debit ?? "");
      const merchant = await world.merchantOf(sale.order);
      const extra = world.refundMovement(refund, merchant, { providerReference: "SIM-REF-PLUS", amount: 700 });
      world.recordRefund(extra);
      await stated(world, extra);
      await world.pass(HOUR);
      const first = world.refundMovement(refund, merchant);
      await says(world, first, extra);
      await correct(world, who, (await open(world)).id, "keep_ours");
      await nextDay(world);
      expect(await open(world)).toMatchObject({ kind: "ours_only", ours: 3_000 });
      const [last] = (await answered(world, who.author, "listStudioStatements", "/v1/studio/statements"))[
        "items"
      ] as Json[];
      expect(last).toMatchObject({ day: today(world, -1), state: "differs", differences: 1 });
      // Once a statement has ours, the 700 may be written off, and couldn't before.
      await stated(world, { ...first, effectiveAt: now(world) });
      const { id, theirs } = await open(world);
      expect(theirs).toBe(700);
      await correct(world, who, id, "loss");
      expect(await states(world, sale.payment.debit)).toEqual([["confirmed", null, 3_000]]);
    }),
  );
  it(
    "the rest of our refund under another reference: it isn't lost while our own is short",
    scripted(async (world) => {
      const { author } = await two(world);
      const { say, first } = await refunded(world);
      const rest = say({ providerReference: "SIM-REF-REST", amount: 1_500 });
      await stated(world, { ...first, amount: 1_500 }, rest);
      await world.pass(HOUR);
      const found = await differencesOf(world);
      expect(found.map(({ kind, theirs }) => [kind, theirs]).sort()).toEqual([
        ["amount", 1_500],
        ["partner_only", 1_500],
      ]);
      for (const { id } of found) expect(kinds(await readDifference(world, author, id))).toEqual(["keep_ours"]);
    }),
  );
  it(
    "one that still waits, and that comes in two halves: two people say that it's whole, and it's confirmed",
    scripted(async (world) => {
      const who = await two(world);
      const { id, said, payment } = await refundOf(world, 7_500);
      await stated(world, said);
      await stated(world, { ...said, effectiveAt: now(world) });
      await world.pass(HOUR);
      const read = await readDifference(world, who.author, id);
      expect(read).toMatchObject({ kind: "amount", gap_xof: 0, partner: { amount_xof: 7_500, times: 2 } });
      expect(kinds(read)).toEqual(["keep_ours"]);
      await correct(world, who, id, "keep_ours");
      await nextDay(world);
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 15_000]]);
      expect(await settled(world)).toEqual([true]);
    }),
  );
});

/** The refund of `refunded`, that no statement has, and that two people settled had left all the same. */
async function keptMissing(world: PaymentWorld) {
  const who = await two(world);
  const its = await refunded(world);
  await nextDay(world);
  await world.pass(HOUR);
  const { id, kind } = await open(world);
  expect(kind).toBe("ours_only");
  await correct(world, who, id, "keep_ours");
  return { ...its, who };
}
describe("our own movement, that no statement has: what else the partner says of it (T34, T43)", () => {
  it.each([2_000, 3_700])(
    "%d, once two people settled that it left: that's another difference, and the end of it once settled",
    (amount) =>
      scripted(async (world) => {
        const { who, first, payment } = await keptMissing(world);
        await says(world, { ...first, amount });
        const { id, ...its } = await open(world);
        expect(its).toMatchObject({ kind: "amount", ours: 3_000, theirs: amount });
        expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
        expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
        await correct(world, who, id, "keep_ours");
        await says(world, { ...first, amount });
        expect(await settled(world)).toEqual([true, true]);
        expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
      })(),
  );
  it(
    "another sum, before anyone settled it: the difference has that sum",
    scripted(async (world) => {
      const { first } = await refunded(world);
      await nextDay(world);
      await world.pass(HOUR);
      expect(await open(world)).toMatchObject({ kind: "ours_only" });
      await says(world, { ...first, amount: 3_700 });
      expect(await open(world)).toMatchObject({ kind: "amount", ours: 3_000, theirs: 3_700 });
      await says(world, first);
      expect(await open(world)).toMatchObject({ kind: "ours_only", ours: 3_000 });
    }),
  );
  it(
    "that it failed, and was made under another reference: the other isn't lost, until a statement has ours too",
    scripted(async (world) => {
      const { who, say, first, payment } = await keptMissing(world);
      const real = say({ providerReference: "SIM-REF-REAL", effectiveAt: now(world) });
      await says(world, real, failed(first));
      await stated(world, real);
      await world.pass(HOUR);
      const { id } = await open(world);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
      await correct(world, who, id, "keep_ours");
      expect(await settled(world)).toEqual([true, true]);
      await says(world, first, real);
      await stated(world, { ...first, effectiveAt: now(world) });
      const both = await open(world);
      expect(both).toMatchObject({ kind: "twice", ours: 3_000, times: 2 });
      await correct(world, who, both.id, "loss");
      expect(await world.money(payment)).toMatchObject({ losses_allocated: 3_000 });
    }),
  );
  it(
    "two of them settled while the statement of our own day is late, then it comes without ours: each is on its own",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first } = await refunded(world);
      const letGo = holdBack(world, today(world));
      await nextDay(world);
      const again = say({ providerReference: "SIM-REF-AGAIN" });
      await says(world, again, first);
      await nextDay(world);
      await world.pass(HOUR);
      const { id, kind } = await open(world);
      expect(kind).toBe("twice");
      await correct(world, who, id, "keep_ours");
      letGo();
      await nextDay(world);
      await nextDay(world);
      // One more, since: what was settled said nothing of it.
      await says(world, say({ providerReference: "SIM-REF-THIRD", effectiveAt: now(world) }), first, again);
      const left = (await differencesOf(world)).filter(({ settled: done }) => !done);
      expect(left.map(({ kind: of, times }) => [of, times]).sort()).toEqual([
        ["ours_only", null],
        ["partner_only", 1],
        ["partner_only", 1],
      ]);
    }),
  );
  it(
    "700 more settled first, then a statement that has ours, without another word: nothing is to verify",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment } = await refunded(world);
      await says(world, say({ providerReference: "SIM-REF-PLUS", amount: 700 }), first);
      await nextDay(world);
      await world.pass(HOUR);
      const more = (await differencesOf(world)).find(({ kind }) => kind === "partner_only") ?? never();
      await correct(world, who, more.id, "keep_ours");
      expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
      await stated(world, { ...first, effectiveAt: now(world) });
      expect(await settled(world)).toEqual([true, true]);
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
    }),
  );
});
describe("a refund that its statements have in parts (T34, T40)", () => {
  it(
    "two parts that aren't the same, of one that waits: they may add up, two people say that it's whole",
    scripted(async (world) => {
      const who = await two(world);
      const { id, said, payment, refund } = await refundOf(world, 10_000);
      await stated(world, said);
      const rest = { ...said, amount: 5_000, effectiveAt: now(world) };
      await stated(world, rest);
      await world.pass(HOUR);
      const read = await readDifference(world, who.author, id);
      expect(read).toMatchObject({ kind: "amount", gap_xof: 0, partner: { amount_xof: 15_000, times: 1 } });
      expect(kinds(read)).toEqual(["keep_ours"]);
      await correct(world, who, id, "keep_ours");
      world.recordRefund(said, rest);
      await world.hint(refund, "refund");
      await nextDay(world);
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 15_000]]);
      expect(await settled(world)).toEqual([true]);
    }),
  );
  it(
    "two parts of ours, that its record says too: they agree, once it says both",
    scripted(async (world) => {
      const { first, payment, refund } = await refunded(world);
      const [one, other] = [
        { ...first, amount: 1_000 },
        { ...first, amount: 2_000 },
      ];
      await stated(world, one, other);
      for (const [record, trouble] of [
        [[one], "mismatch"],
        [[one, other], null],
      ] as const) {
        world.recordRefund(...record);
        await world.hint(refund, "refund");
        await world.pass(DAY);
        expect(await states(world, payment.debit)).toEqual([["confirmed", trouble, 3_000]]);
      }
      expect(await differencesOf(world)).toEqual([]);
    }),
  );
  it(
    "half of it under each of two references: once two people said that it left, the other half isn't lost",
    scripted(async (world) => {
      const who = await two(world);
      const { said, payment } = await refundOf(world, 7_500);
      const rest = { ...said, providerReference: "SIM-REF-REST" };
      world.recordRefund(said, rest);
      await world.tell(rest);
      await stated(world, said, rest);
      await world.pass(HOUR);
      const [first = never(), ...others] = (await differencesOf(world)).filter(({ kind }) => kind === "amount");
      expect(others).toEqual([]);
      await correct(world, who, first.id, "keep_ours");
      expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 15_000]]);
      const { id } = await open(world);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
      await correct(world, who, id, "keep_ours");
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 15_000]]);
    }),
  );
});

describe("what its record says of ours that a statement has (T34)", () => {
  it.each([
    ["to another shop", (its: Movement) => [{ ...its, merchant: "SHOP-OTHER" }]],
    ["twice", (its: Movement) => [its, its]],
    ["not at all, but of another that failed", (its: Movement) => [{ ...failed(its), providerReference: "SIM-NO" }]],
    ["in progress", (its: Movement) => [{ ...its, status: "pending" as const, effectiveAt: null }]],
  ] as const)("%s: it's to verify, whatever the statement has", (_, record) =>
    scripted(async (world) => {
      const { first, payment, refund } = await refunded(world);
      await stated(world, first);
      world.recordRefund(...record(first));
      await world.hint(refund, "refund");
      await world.pass(DAY);
      expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
    })(),
  );
});

describe("money of ours that came back, once something else was corrected (T34)", () => {
  it(
    "its first message comes again: its record is asked, and it stays to verify",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment } = await refunded(world);
      const extra = say({ providerReference: "SIM-REF-PLUS", amount: 700 });
      await says(world, extra, first);
      await stated(world, first, extra);
      await world.pass(HOUR);
      await correct(world, who, (await open(world)).id, "keep_ours");
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
      await says(world, { ...first, status: "reversed", code: "TAKEN_BACK", reversedAt: now(world) }, extra);
      expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
      await world.tell(first);
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
    }),
  );
});

describe("what its record has settled since (T34)", () => {
  it(
    "700 it no longer has, then an answer nobody can read: a second refund is judged on its own",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first, payment, refund } = await refunded(world);
      await world.tell(say({ providerReference: "SIM-REF-PLUS", amount: 700 }));
      await world.pass(HOUR);
      world.script.refund = new PartnerUnreadable("a question", "<html>");
      await world.hint(refund, "refund");
      await world.pass(HOUR);
      const second = say({ providerReference: "SIM-REF-AGAIN" });
      await says(world, second, first);
      await stated(world, first, second);
      await world.pass(HOUR);
      const { id } = await open(world);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours", "loss"]);
      await correct(world, who, id, "loss");
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
    }),
  );
  it(
    "700 a statement has, then an answer nobody can read, then one without them: they may still be written off",
    scripted(async (world) => {
      const { author } = await two(world);
      const { say, first, refund } = await refunded(world);
      const extra = say({ providerReference: "SIM-REF-PLUS", amount: 700 });
      await says(world, extra, first);
      await stated(world, first, extra);
      await world.pass(HOUR);
      world.script.refund = new PartnerUnreadable("a question", "<html>");
      await world.hint(refund, "refund");
      await world.pass(HOUR);
      const { id } = await open(world);
      expect(kinds(await readDifference(world, author, id))).toEqual(["keep_ours"]);
      world.recordRefund(first);
      await world.hint(refund, "refund");
      await world.pass(HOUR);
      expect(kinds(await readDifference(world, author, id))).toEqual(["keep_ours", "loss", "partner_fee"]);
    }),
  );
  it(
    "700 it no longer has, then nothing at all of the refund: that's said of the refund, and it's to verify",
    scripted(async (world) => {
      const { say, first, payment, refund } = await refunded(world);
      await stated(world, first);
      await world.tell(say({ providerReference: "SIM-REF-PLUS", amount: 700 }));
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
      world.recordRefund();
      await world.hint(refund, "refund");
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", "mismatch", 3_000]]);
      const { partner_status: status } = await lastWord(world, refund.id);
      expect(status).toBe("not_received");
    }),
  );
  it(
    "nothing at all of a refund that no statement has yet: its history says so once",
    scripted(async (world) => {
      const { author } = await two(world);
      const { refund, say } = await refunded(world);
      await world.tell(say({ providerReference: "AAA-FIRST-BY-NAME", amount: 700 }));
      // Heard before the record loses the refund: of two messages due at once, the worker may take either first.
      await world.pass(0);
      world.recordRefund();
      await world.hint(refund, "refund");
      await world.pass(HOUR);
      const read = await answered(world, author, "getStudioRefund", `/v1/studio/refunds/${refund.id}`);
      expect((read["history"] as Json[]).filter(({ said }) => said === "not_received")).toHaveLength(1);
    }),
  );
  it(
    "a movement it denied when our side was kept, and says again since: it opens again, and may be written off",
    scripted(async (world) => {
      const who = await two(world);
      const { say, first } = await refunded(world);
      const extra = say({ providerReference: "SIM-REF-PLUS", amount: 700 });
      await says(world, failed(extra), first);
      await stated(world, first, extra);
      await says(world, failed(extra), first);
      const { id } = await open(world);
      expect(kinds(await readDifference(world, who.author, id))).toEqual(["keep_ours"]);
      await correct(world, who, id, "keep_ours");
      expect(await settled(world)).toEqual([true]);
      await says(world, extra, first);
      const again = await open(world);
      expect(kinds(await readDifference(world, who.author, again.id))).toEqual(["keep_ours", "loss", "partner_fee"]);
    }),
  );
  it(
    "700 a message told of, and that the record doesn't have: a correction of something else doesn't bring them back",
    scripted(async (world) => {
      const who = await two(world);
      const { say, payment, refund } = await refunded(world);
      await world.tell(say({ providerReference: "SIM-REF-PLUS", amount: 700 }));
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
      amend(world, today(world), (lines) => lines.filter((line) => line.kind !== "refund"));
      await nextDay(world);
      await world.pass(HOUR);
      const { id, kind } = await open(world);
      expect(kind).toBe("ours_only");
      const read = await attachAnswer(world, who.author, id);
      expect(holding(read, "keep_ours").flat()).not.toContain("partner_difference");
      await correct(world, who, id, "keep_ours");
      await world.hint(refund, "refund");
      await world.pass(HOUR);
      await nextDay(world);
      expect(await settled(world)).toEqual([true]);
      expect(await states(world, payment.debit)).toEqual([["confirmed", null, 3_000]]);
    }),
  );
  it(
    "a second refund told on a later day than the first: nobody decides before the statement of that day",
    scripted(async (world) => {
      const { author } = await two(world);
      const { say, first } = await refunded(world);
      await stated(world, first);
      await world.pass(HOUR);
      const second = say({ providerReference: "SIM-REF-AGAIN" });
      world.recordRefund(first, second);
      await world.tell(second);
      await world.pass(5 * MINUTE);
      const { id } = await open(world);
      expect(await readDifference(world, author, id)).toMatchObject({ day: today(world), kind: "twice", options: [] });
    }),
  );
  it(
    "a payment and a refund that its statements have in two halves: nothing differs once both are there",
    scripted(async (world) => {
      const its = await asked(world);
      world.record(its.say());
      await world.tell(its.say());
      await world.pass(MINUTE);
      const half = (): StatementLine => ({
        ...lineFor({ ...its.say(), amount: 7_500, effectiveAt: now(world) }),
        direction: "in",
      });
      for (const open of [[false], [true]]) {
        const line = half();
        amend(world, today(world), (lines) => [...lines, line]);
        await nextDay(world);
        expect(await settled(world)).toEqual(open);
      }
      const { first } = await refunded(world);
      await stated(world, { ...first, amount: 1_500 });
      expect(await open(world)).toMatchObject({ movement: "refund", kind: "amount", theirs: 1_500 });
      await stated(world, { ...first, amount: 1_500, effectiveAt: now(world) });
      expect(await settled(world)).toEqual([true, true]);
    }),
  );
});
