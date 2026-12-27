// A payout the partner refused, then says it paid (spec §12, §16, §19; S11; T1, T34, T41, T42, T55; F16; FQ126, FQ128;
// docs/plans/stage-4-settlements.md section 5): its sales were free again by then. Until slice 9 settles it, that money goes
// to nobody a second time, neither to the shop by the next payout nor to the buyer by a refund, and Studio finds the
// payout among those to check. ./payouts.test.ts has the other ways a payout goes.
import { ensureStatements, PartnerUnreachable } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import {
  answerShop,
  deciding,
  onlyCase,
  previewed,
  report,
  staff,
  studioPath,
  studioStep,
  send as write,
} from "../support/money-cases.ts";
import { ask, people, readAs, refusal, someone, type Json } from "./asks.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  prepare,
  preview,
  recordPayout,
  sendNow,
  sendsOf,
  sold,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
// The preparation reads every shop, and each test starts its clock again: the next one finds no other's sales.
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

/** The partner says only what the test does. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trialOn(sql)(body, undefined, false);
const FAILED = { status: "failed", code: "REFUSED", effectiveAt: null } as const;

const one = async (world: PaymentWorld, who: string, id: string) =>
  readAs("getStudioPayout", await ask(world, who, "GET", `/v1/studio/payouts/${id}`));
const toCheck = async (world: PaymentWorld, who: string) => {
  const page = readAs("listStudioPayouts", await ask(world, who, "GET", "/v1/studio/payouts?state=to_verify"));
  const work = readAs("getStudioOverview", await ask(world, who, "GET", "/v1/studio/overview"))["finance"] as Json;
  return { listed: (page["items"] as Json[]).map(({ id }) => id), counted: work["payouts_to_check"] };
};
const heldBy = async (world: PaymentWorld, who: string, branch: string) => {
  const page = await ask(world, who, "GET", `/v1/studio/held-sales?branch_id=${branch}`);
  const items = readAs("listStudioHeldSales", page)["items"] as Json[];
  return items.map((sale) => (sale["holds"] as Json[]).map(({ reason }) => reason));
};
/** The worker takes up what's due of `kind` a minute later than it would. */
const later = (world: PaymentWorld, kind: string) =>
  world.sql`UPDATE app.job SET run_at = run_at + interval '1 minute' WHERE kind = ${kind} AND state = 'queued'`;

/**
 * A shop whose payout of one sale of 15 000 was refused, by a movement that failed or before there was any: the sale waits
 * in the next one.
 */
async function refused(world: PaymentWorld, how: "failed" | "declined" = "failed") {
  const admin = await someone(world, "admin");
  const shop = await paidShop(world);
  const sale = await sold(world, shop);
  await world.pass(HELD_FOR);
  await prepare(world);
  const { id } = await onlyPayout(world, shop);
  world.script.payout = new PartnerUnreachable("a test that says nothing yet");
  await sendNow(world, admin, [id]);
  await world.work();
  const first = await onlyPayout(world, shop);
  const say = (over = {}) => payoutMovement(world, first, shop.merchant, over);
  if (how === "failed") recordPayout(world, say(FAILED));
  else world.script.payout = { movements: [], declined: "NOT_ACCEPTED", raw: "a test's answer" };
  await world.pass(HOUR);
  await prepare(world);
  const [was, next] = await payoutsOf(world, shop);
  expect(was).toMatchObject({ id, state: "refused", trouble: null, asks: false, pays: [] });
  if (next === undefined) throw new Error("its sale waits in no payout");
  expect(next).toMatchObject({ state: "preparing", pays: [sale.order] });
  /** The partner's message: it paid it. Its record then says what the test makes it say. */
  const paidAfterAll = async () => {
    await world.tell(say());
    await world.work();
    expect((await payoutsOf(world, shop))[0]).toMatchObject({ id, state: "refused", asks: true });
  };
  return { admin, shop, sale, first, next, say, paidAfterAll };
}
/** The same, its buyer having reported a problem, and its shop heard: giving the money back is open. */
async function disputed(world: PaymentWorld) {
  const its = await refused(world);
  const { admin, shop, sale } = its;
  const owner = await staff(world, shop, "owner");
  const { id } = await report(world, sale.buyer, sale.payment.id, "defective");
  const caseId = id as string;
  const side = (await onlyCase(world, owner, shop))["id"] as string;
  world.clock.advance(MINUTE);
  await studioStep(world, admin, caseId, "shop-messages", { text: "Que s'est-il passé ?", question: true });
  world.clock.advance(MINUTE);
  await answerShop(world, owner, shop, side, { text: "Le ventilateur marchait." });
  world.clock.advance(MINUTE);
  const read = await previewed(world, admin, caseId);
  expect(ends(read)).toEqual([
    ["supplied_as_agreed", false],
    ["given_back", false],
  ]);
  return { ...its, caseId, read };
}
/** Each end a preview offers, and whether it would wait for the partner's word. */
const ends = (read: Json) => (read["ends"] as Json[]).map(({ decision, waits_for_payout: waits }) => [decision, waits]);

describe("refused, then said to be paid (T34, T41, T42)", () => {
  it.each<[string, (world: PaymentWorld, its: Awaited<ReturnType<typeof refused>>) => void]>([
    [
      "says it paid it too",
      (world, { say }) => {
        recordPayout(world, say());
      },
    ],
    [
      "still says it failed",
      (world, { say }) => {
        recordPayout(world, say(FAILED));
      },
    ],
    [
      "holds nothing of it",
      (world) => {
        recordPayout(world);
      },
    ],
  ])("is to be checked when the partner's record %s, and its sale is paid by no other", (_, records) =>
    scripted(async (world) => {
      const its = await refused(world);
      const { admin, shop, sale, first, next, paidAfterAll } = its;
      await paidAfterAll();
      records(world, its);
      await world.pass(3 * DAY);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { id: first.id, state: "refused", trouble: "mismatch", asks: false },
        { id: next.id, state: "dropped" },
      ]);
      const read = await one(world, admin, first.id);
      expect(read).toMatchObject({ state: "to_verify", trouble: "mismatch", can_check: true, can_send: false });
      expect(read).not.toHaveProperty("refusal");
      expect(await toCheck(world, admin)).toEqual({ listed: [first.id], counted: 1 });
      expect(await heldBy(world, admin, shop.branch)).toEqual([["partner_difference"]]);
      expect(await world.money(await world.payment(sale.order))).toEqual({
        partner_clearing: 15_000,
        merchant_eligible: 15_000,
      });
    })(),
  );
  it(
    "reads as refused until a day went by without its record, which still says it failed for two minutes (FQ126)",
    scripted(async (world) => {
      const { admin, first, say, paidAfterAll } = await refused(world);
      await paidAfterAll();
      // Asked at once, it may not have caught up: nothing is concluded from it.
      await world.pass(10 * SECOND);
      expect(await one(world, admin, first.id)).toMatchObject({ state: "refused", refusal: "other", can_check: true });
      world.script.payout = new PartnerUnreachable("the line is cut");
      await world.pass(DAY - MINUTE);
      expect(await one(world, admin, first.id)).toMatchObject({ state: "refused" });
      expect((await toCheck(world, admin)).listed).toEqual([]);
      await world.pass(MINUTE);
      expect(await one(world, admin, first.id)).toMatchObject({ state: "to_verify", trouble: "no_answer" });
      expect(await toCheck(world, admin)).toEqual({ listed: [first.id], counted: 1 });
      recordPayout(world, say());
      await world.pass(DAY);
      expect(await one(world, admin, first.id)).toMatchObject({ state: "to_verify", trouble: "mismatch" });
    }),
  );
  it(
    "holds the next payout, though an operator had sent it: nothing more is asked of the partner",
    scripted(async (world) => {
      const { admin, shop, sale, first, next, say, paidAfterAll } = await refused(world);
      await sendNow(world, admin, [next.id]);
      await later(world, "payout.follow");
      await paidAfterAll();
      recordPayout(world, say());
      await world.pass(DAY - HOUR);
      const now = async () => new Map((await payoutsOf(world, shop)).map((its) => [its.id, its]));
      expect((await now()).get(next.id)).toMatchObject({ state: "submitted", sends: true, pays: [sale.order] });
      await world.pass(2 * HOUR);
      expect(sendsOf(world, next)).toBe(0);
      expect(await one(world, admin, next.id)).toMatchObject({ state: "to_verify", trouble: "no_answer" });
      const { listed, counted } = await toCheck(world, admin);
      expect([new Set(listed), counted]).toEqual([new Set([first.id, next.id]), 2]);
    }),
  );
  it(
    "holds one that had left and that the partner never had: it isn't sent again",
    scripted(async (world) => {
      const { admin, shop, first, next, paidAfterAll } = await refused(world);
      world.script.payout = new PartnerUnreachable("the line is cut");
      await sendNow(world, admin, [next.id]);
      await world.work();
      expect(sendsOf(world, next)).toBe(1);
      await paidAfterAll();
      // Its record holds neither, nor will its statements.
      recordPayout(world);
      await ensureStatements(world);
      await world.pass(2 * HOUR);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { id: first.id, state: "refused", trouble: "mismatch" },
        { id: next.id, state: "submitted", sends: false },
      ]);
      // Closed two days after it left, with nothing sent since: its sale is still held, and in no other.
      await world.pass(3 * DAY);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { id: first.id, state: "refused", trouble: "mismatch" },
        { id: next.id, state: "refused", trouble: null, pays: [] },
      ]);
      expect(sendsOf(world, next)).toBe(1);
      expect(await heldBy(world, admin, shop.branch)).toEqual([["partner_difference"]]);
    }),
  );
  it(
    "isn't given back before the partner says where it went: what was previewed is stale, and it now waits (FQ128)",
    scripted(async (world) => {
      const { admin, sale, caseId, read, say, paidAfterAll } = await disputed(world);
      await paidAfterAll();
      const body = deciding(read, "given_back", { product: "returned" });
      const { version } = readAs("getStudioSupportCase", await ask(world, admin, "GET", `${studioPath}/${caseId}`));
      const answer = write(world, admin, `${studioPath}/${caseId}/decision`, body, { version: version as number });
      expect(await refusal(answer)).toEqual([409, "PREVIEW_STALE"]);
      const both = [
        ["supplied_as_agreed", false],
        ["given_back", true],
      ];
      expect(ends(await previewed(world, admin, caseId))).toEqual(both);
      recordPayout(world, say());
      await world.pass(DAY);
      expect(ends(await previewed(world, admin, caseId))).toEqual(both);
      expect(await world.refunds(sale.payment.debit ?? "")).toEqual([]);
    }),
  );
  it(
    "keeps a refund that was decided from leaving",
    scripted(async (world) => {
      const { admin, sale, caseId, read, say, paidAfterAll } = await disputed(world);
      const body = deciding(read, "given_back", { product: "returned" });
      expect(await studioStep(world, admin, caseId, "decision", body)).toMatchObject({ id: caseId });
      await later(world, "refund.follow");
      await paidAfterAll();
      recordPayout(world, say());
      await world.pass(DAY);
      const debit = (await world.payment(sale.order)).debit ?? "";
      const [refund, ...others] = await world.refunds(debit);
      expect([refund, others]).toMatchObject([{ amount: 15_000, state: "due", sends: true }, []]);
      expect(world.askedBack).toEqual([]);
      const seen = await ask(world, admin, "GET", `/v1/studio/refunds/${refund?.id ?? ""}`);
      expect(readAs("getStudioRefund", seen)).toMatchObject({ state: "to_verify", trouble: "late" });
    }),
  );
  it(
    "lets a second debit of the same sale go back, and be made again: the shop was never paid with it",
    scripted(async (world) => {
      const { admin, sale, shop, say, paidAfterAll } = await refused(world);
      world.script.refund = { movements: [], declined: "NOT_ACCEPTED", raw: "a test's answer" };
      await paidAfterAll();
      recordPayout(world, say());
      await world.pass(HOUR);
      await world.tell(world.movement(sale.payment, shop.merchant, { providerReference: "SIM-PAY-TWICE" }));
      await world.pass(MINUTE);
      const [second] = await world.sql<{ debit: string }[]>`
        SELECT debit_id AS debit FROM app.payment WHERE repeats = ${sale.payment.id}`;
      const [refund, ...others] = await world.refunds(second?.debit ?? "");
      expect([refund?.amount, others]).toEqual([15_000, []]);
      expect(world.askedBack).toContain(`send ${refund?.reference ?? ""}`);
      const seen = await ask(world, admin, "GET", `/v1/studio/refunds/${refund?.id ?? ""}`);
      expect(readAs("getStudioRefund", seen)).toMatchObject({ trouble: "refused", can_resend: true });
    }),
  );
  it(
    "keeps a refund the partner refused from being made again (T41)",
    scripted(async (world) => {
      const { admin, sale, caseId, read, paidAfterAll } = await disputed(world);
      world.script.refund = { movements: [], declined: "NOT_ACCEPTED", raw: "a test's answer" };
      await studioStep(world, admin, caseId, "decision", deciding(read, "given_back", { product: "returned" }));
      await world.pass(HOUR);
      const [refund] = await world.refunds((await world.payment(sale.order)).debit ?? "");
      const path = `/v1/studio/refunds/${refund?.id ?? ""}`;
      const look = async () => readAs("getStudioRefund", await ask(world, admin, "GET", path));
      const before = await look();
      expect(before).toMatchObject({ trouble: "refused", can_resend: true });
      await paidAfterAll();
      const after = await look();
      expect(after).toMatchObject({ trouble: "refused", can_resend: false });
      for (const { version } of [before, after]) {
        const again = write(world, admin, `${path}/relaunches`, { reason: "Refusé." }, { version: version as number });
        expect((await refusal(again))[0]).toBe(409);
      }
      expect(await world.refunds((await world.payment(sale.order)).debit ?? "")).toHaveLength(1);
    }),
  );
});

describe("refused, then said to go on (F04, T34)", () => {
  it.each([
    ["that same movement, an older word that comes late: nothing is asked", "failed", false],
    ["another it had never named: its record is asked", "declined", true],
  ] as const)("%s", (_, how, asks) =>
    scripted(async (world) => {
      const { shop, first, say, paidAfterAll } = await refused(world, how);
      await world.tell(say({ status: "pending", effectiveAt: null }));
      await world.work();
      expect((await payoutsOf(world, shop))[0]).toMatchObject({ id: first.id, state: "refused", asks });
      if (!asks) return paidAfterAll();
      recordPayout(world, say({ status: "pending", effectiveAt: null }));
      await world.pass(DAY);
      expect((await payoutsOf(world, shop))[0]).toMatchObject({ state: "refused", trouble: "mismatch" });
    })(),
  );
});

describe("paid, then said otherwise (T34, T55)", () => {
  it(
    "is to be checked, its money where it was",
    scripted(async (world) => {
      const { admin, shop, sale, next } = await refused(world);
      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      await sendNow(world, admin, [next.id]);
      await world.work();
      const its = { ...next, amount: 15_000 };
      recordPayout(world, payoutMovement(world, its, shop.merchant));
      await world.pass(MINUTE);
      expect(await one(world, admin, next.id)).toMatchObject({ state: "paid", can_check: false });
      const back = payoutMovement(world, its, shop.merchant, {
        status: "reversed",
        reversedAt: 1_799_000_000_000_000n,
      });
      recordPayout(world, back);
      await world.tell(back);
      await world.pass(HOUR);
      const read = await one(world, admin, next.id);
      expect(read).toMatchObject({ state: "to_verify", trouble: "mismatch", can_check: true });
      expect(read).not.toHaveProperty("paid_at");
      expect(await toCheck(world, admin)).toEqual({ listed: [next.id], counted: 1 });
      expect(await world.money(await world.payment(sale.order))).toEqual({});
    }),
  );
});

describe("a doubt about the payment itself, or a refund of it (T42)", () => {
  it(
    "holds its sale as soon as the partner says otherwise, before its record is asked",
    scripted(async (world) => {
      const { admin, shop, sale, next } = await refused(world);
      const said = { providerReference: sale.payment.theirs ?? "", status: "failed", effectiveAt: null } as const;
      await world.tell(world.movement(sale.payment, shop.merchant, said));
      await world.work();
      expect((await world.payment(sale.order)).asks).toBe(true);
      expect(await heldBy(world, admin, shop.branch)).toEqual([["partner_difference"]]);
      expect((await preview(world, admin, [next.id]))["left_out"]).toMatchObject([{ why: "nothing_left" }]);
      // It says it was right: the sale is paid as it was to be.
      await world.pass(HOUR);
      expect((await world.payment(sale.order)).asks).toBe(false);
      expect(await preview(world, admin, [next.id])).toMatchObject({ total_xof: 15_000, left_out: [] });
    }),
  );
});
