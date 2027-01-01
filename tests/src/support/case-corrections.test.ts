// Who bears a payment the partner took back, settled by two people on its case (proposeStudioCaseCorrection,
// decideStudioCorrection; spec §12, §16, §17, §19; S07, M18, M19; F10, F14; T1, T7, T9, T24, T34, T38 to T43, T54; FQ125,
// FQ127, FQ128; ADR-057, ADR-077; docs/plans/stage-4-corrections.md section 5): what may be proposed and when, what each
// does to the sale's money and to its shop, and what's refused. Each answer is checked against the contract.
// ./recovery.test.ts has the case itself, ../money/corrections.test.ts the corrections of a difference.
import { randomUUID } from "node:crypto";
import { shareKept } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { answered, people, readAs, refusal, someone, type Json } from "../money/asks.ts";
import { correct, decided, deciding, journal, NOTE, open, putIn, WHY } from "../money/correction-world.ts";
import { OPENED, removeOrders } from "../money/orders.ts";
import { DAY, HOUR, inTurn, MINUTE, trialOn, type PaymentWorld } from "../money/payment-world.ts";
import { HELD_FOR, onlyPayout, payoutsOf, prepare, sendNow } from "../money/payout-world.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { differencesOf, nextDay } from "../money/statement-world.ts";
import { randomId } from "../random.ts";
import {
  casesPath,
  deciding as decidingCase,
  myCase,
  previewed,
  resolution,
  send,
  shopsCase,
  silentAbout,
  staff,
  studioCase,
  studioPath,
  studioStep,
} from "./money-cases.ts";
import { answeredCase, debtOf, paidOut } from "./paid-cases.ts";
import {
  moneyOf,
  offeredOn,
  proposedOn,
  proposingOn,
  recoveryOf,
  saleAt,
  settledOn,
  shopsOf,
  support,
  takenBack,
  takenBackOnStatement,
  TOLD,
} from "./recovery-cases.ts";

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
/** Past a sale's wait, at an hour of the day when payouts are prepared. */
const PAYABLE = HELD_FOR + 6 * HOUR;
const NOTHING = { refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 0, lost_xof: 0, left_xof: 0, frees: [] };
/** A case's steps as Studio reads them, with their words. */
const stepsOf = (read: Json) => (read["history"] as Json[]).map(({ kind, text }) => [kind, text]);
/** How a payment's sale reads on that payment's page. */
const shareOf = async (world: PaymentWorld, who: string, paymentId: string) =>
  ((await answered(world, who, "getStudioPayment", `/v1/studio/payments/${paymentId}`))["order"] as { share: Json })
    .share;
/** What a branch's page says of its money. */
const branchMoney = (world: PaymentWorld, who: string, { branch }: { readonly branch: string }) =>
  answered(world, who, "getBranchFinances", `/v1/branches/${branch}/finances`);

/** What its shop keeps of a sale, as the page of its plan adds it up (M15; ../pro/campaign-counter.test.ts). */
const keptOf = (world: PaymentWorld, { debit }: { readonly debit: string | null }): Promise<number> =>
  world.sql.begin(async (tx) => {
    const [row] = await tx<{ xof: number }[]>`SELECT ${shareKept(tx, tx`${debit}`)}::float8 AS xof`;
    return row?.xof ?? 0;
  });

describe("who may be made to bear it (spec §17; F10; T34, T39, T43)", () => {
  it.each([
    ["before its payout", "shop_bears", 0],
    ["before its payout", "loss", 10_000],
    ["after it", "shop_bears", 0],
    ["after it", "loss", 10_000],
  ] as const)(
    "leaves the shop its share when Mon Bro bears it, and none of it when the shop does: taken back %s, %s",
    async (when, kind, kept) => {
      await trial(async (world) => {
        const early = when === "before its payout";
        const its = early ? await saleAt(world, 10_000) : await paidOut(world, 10_000);
        const pair = { author: await someone(world, "finance"), approver: await someone(world, "admin") };
        expect(await keptOf(world, its.payment)).toBe(10_000);
        await takenBackOnStatement(world, its.payment);
        expect(await keptOf(world, its.payment)).toBe(0);
        const id = await recoveryOf(world, pair.author, its.payment.id);
        await settledOn(world, pair, id, kind);
        expect(await keptOf(world, its.payment)).toBe(kept);
        // What the shop bore of it, for no more than it had: Mon Bro loses the rest.
        if (kind === "shop_bears") await settledOn(world, pair, id, "loss");
        expect(await keptOf(world, its.payment)).toBe(kept);
      })();
    },
  );
  it(
    "is offered once a statement has it: its shop for what it had, or nobody, which frees the sale; to finance alone",
    trial(async (world) => {
      const its = await saleAt(world, 10_000);
      const { payment, shop, author, order } = its;
      await takenBack(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      expect(await moneyOf(world, author, id)).toMatchObject({ correction_options: [], corrections: [] });
      await nextDay(world);
      const money = await moneyOf(world, author, id);
      expect(money).not.toHaveProperty("options_wait_for");
      expect(money).not.toHaveProperty("decision");
      expect(money["correction_options"]).toEqual([
        // 5 000 of the 15 000 had already gone back: the shop has 10 000 of it at most.
        {
          kind: "shop_bears",
          needs_proof: false,
          effect: { ...NOTHING, amount_xof: 15_000, shop_loses_xof: 10_000, left_xof: 5_000 },
        },
        {
          kind: "loss",
          needs_proof: false,
          effect: {
            ...{ ...NOTHING, amount_xof: 15_000, lost_xof: 15_000 },
            frees: [
              {
                sale_id: order,
                reference: expect.any(String) as string,
                branch: expect.objectContaining({ id: shop.branch }) as object,
                share_xof: 10_000,
                // Its money left the partner: it waits until Mon Bro has put as much there (FQ149).
                still_held_by: ["loss_to_cover"],
              },
            ],
          },
        },
      ]);
      // Support works the case, and reads none of that; nor does the shop.
      const helper = await support(world);
      const supports = await studioCase(world, helper, id);
      for (const absent of ["correction_options", "options_wait_for", "corrections"])
        expect(supports["money"], absent).not.toHaveProperty(absent);
      const version = supports["version"];
      expect(await refusal(proposingOn(world, helper, id, "loss", version))).toEqual([403, "FORBIDDEN"]);
      expect(await shopsOf(world, its.owner, shop)).toMatchObject({ state: "open", held_xof: 10_000 });
    }),
  );
  it(
    "is only a loss before the handover: the shop had nothing, its order ended, and a refund had left",
    trial(async (world) => {
      const its = await saleAt(world, 10_000, false);
      await takenBackOnStatement(world, its.payment);
      const id = await recoveryOf(world, its.author, its.payment.id);
      expect(await offeredOn(world, its.author, id)).toEqual({
        loss: { ...NOTHING, amount_xof: 5_000, lost_xof: 5_000 },
      });
      await settledOn(world, its, id, "loss");
      const over = await studioCase(world, its.author, id);
      expect(over).toMatchObject({ state: "resolved", resolution: { decision: "loss_not_to_shop" } });
      expect(over["resolution"]).not.toHaveProperty("rest_lost");
      const theirs = await shopsOf(world, its.owner, its.shop);
      expect(theirs).toMatchObject({
        ...{ state: "resolved", can_appeal: false, decision: { outcome: "loss_not_to_shop", message: TOLD.loss } },
      });
      expect(theirs["decision"]).not.toHaveProperty("not_paid_xof");
      expect(await journal(world, its.payment.debit)).toContain("taken_back_lost 5000");
    }),
  );
  it(
    "waits for a payout on its way: the partner says first where the money is (ADR-077)",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, author, approver, shop } = its;
      await world.pass(HELD_FOR);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      await world.plays.play("payout", payout.reference, "two_days");
      await sendNow(world, approver, [payout.id]);
      await world.pass(MINUTE);
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      const read = await studioCase(world, author, id);
      expect(read["money"]).toMatchObject({
        ...{ correction_options: [], options_wait_for: { kind: "payout", id: payout.id, reference: payout.reference } },
      });
      expect(await refusal(proposingOn(world, author, id, "loss", read["version"]))).toEqual([409, "STATE_CONFLICT"]);
      // Paid in the end: its shop would owe what it then had.
      await world.pass(DAY);
      await nextDay(world);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed" });
      expect(await offeredOn(world, author, id)).toMatchObject({ shop_bears: { shop_owes_xof: 15_000 } });
    }),
  );
  it(
    "waits for a refund still owed, which may give its buyer some of that money again",
    trial(async (world) => {
      const its = await saleAt(world, 10_000, true, "two_days");
      const { payment, author } = its;
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      const [refund] = await world.refunds(payment.debit ?? "");
      const read = await studioCase(world, author, id);
      expect(read["money"]).toMatchObject({
        ...{
          correction_options: [],
          options_wait_for: { kind: "refund", id: refund?.id, reference: refund?.reference },
        },
      });
      expect(await refusal(proposingOn(world, author, id, "loss", read["version"]))).toEqual([409, "STATE_CONFLICT"]);
      await world.pass(DAY);
      await nextDay(world);
      expect(await offeredOn(world, author, id)).toMatchObject({
        shop_bears: { shop_loses_xof: 10_000, left_xof: 5_000 },
      });
    }),
  );
});

describe("the shop bears it (spec §17; F10, F14; T38 to T43)", () => {
  it(
    "out of its share while the partner holds it, once another person approves it: the case ends, and its shop reads it",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, shop, owner, author, approver, buyer, order } = its;
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      const before = await studioCase(world, author, id);
      const waiting = await proposedOn(world, author, id, "shop_bears");
      expect(waiting).toMatchObject({
        ...{ reason: WHY, shop_message: TOLD.shop_bears, version: 1, can_approve: false, by: { user_id: author } },
        effect: { ...NOTHING, amount_xof: 15_000, shop_loses_xof: 15_000 },
      });
      expect(waiting).not.toHaveProperty("difference_id");
      // Nothing moved, its shop reads nothing of it, and another person finds it in the queue.
      const proposed = await studioCase(world, approver, id);
      expect(proposed).toMatchObject({
        ...{ state: "open", version: (before["version"] as number) + 1 },
        money: { correction_options: [], corrections: [{ id: waiting["id"], can_approve: true }] },
      });
      expect(proposed["history"]).toEqual(before["history"]);
      expect(proposed["money"]).not.toHaveProperty("decision");
      const unread = await shopsOf(world, owner, shop);
      expect(unread).toMatchObject({ state: "open", held_xof: 15_000 });
      silentAbout(unread, TOLD.shop_bears, WHY);
      const queue = async (who: string) =>
        (await answered(world, who, "listStudioSupportCases", `${studioPath}?kind=money_recovery`))["items"] as Json[];
      const inQueue = async (who: string) => (await queue(who)).find((one) => one["id"] === id);
      expect(await inQueue(approver)).toMatchObject({ correction_waits: true });
      expect(await inQueue(await support(world))).not.toHaveProperty("correction_waits");

      const approved = await decided(world, approver, waiting["id"], "approve");
      expect(approved).toMatchObject({
        ...{ id: waiting["id"], state: "approved", case_id: id, decided_by: { user_id: approver }, version: 2 },
        ...{ decision_note: NOTE, shop_message: TOLD.shop_bears, can_approve: false },
      });
      const after = await studioCase(world, author, id);
      expect(after).toMatchObject({
        ...{ state: "resolved", can_ask_shop: false, can_decide: false },
        resolution: {
          ...{ outcome: "closed", decision: "loss_to_shop", message: TOLD.shop_bears, by: { user_id: approver } },
          reason: approved["reference"],
        },
        money: {
          ...{ decision: "loss_to_shop", correction_options: [], corrections: [{ state: "approved" }] },
          order: { state: "successful", share: { amount_xof: 0, state: "none", reasons: [] } },
        },
      });
      expect(after["resolution"]).not.toHaveProperty("shop_message");
      expect(after["money"]).not.toHaveProperty("debt");
      expect((after["history"] as Json[]).at(-1)).toMatchObject({
        ...{ kind: "resolved", text: TOLD.shop_bears, by: { user_id: approver } },
      });
      expect(await inQueue(approver)).not.toHaveProperty("correction_waits");
      // Support reads who bears it, and not why.
      silentAbout(await studioCase(world, await support(world), id), WHY, NOTE);

      const theirs = await shopsOf(world, owner, shop);
      expect(theirs).toMatchObject({
        ...{ state: "resolved", can_add: false, can_appeal: true },
        decision: { outcome: "loss_to_shop", message: TOLD.shop_bears, not_paid_xof: 15_000 },
      });
      expect(theirs).not.toHaveProperty("held_xof");
      expect(theirs).not.toHaveProperty("debt");
      silentAbout(theirs, WHY, NOTE, author, approver, id, approved["reference"] as string, buyer);

      expect(await journal(world, payment.debit)).toContain("taken_back_borne_by_shop 15000");
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: null });
      // No payout takes it, however long it waits (T43).
      await world.pass(PAYABLE);
      await prepare(world);
      expect(await payoutsOf(world, shop)).toEqual([]);
      const audited = await world.sql<{ action: string; reason: string }[]>`
        SELECT action, reason FROM app.audit_event WHERE target_id IN (${id}, ${waiting["id"] as string}) ORDER BY action`;
      expect([...audited]).toEqual([
        { action: "correction.approve", reason: NOTE },
        { action: "support_case.propose_correction", reason: WHY },
      ]);
    }),
  );
  it(
    "for what it had of it, and what's left is another's: the case goes on, and a loss of the rest ends it",
    trial(async (world) => {
      const its = await saleAt(world, 10_000);
      const { payment, shop, owner, author, order } = its;
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      await settledOn(world, its, id, "shop_bears");
      const part = await studioCase(world, author, id);
      expect(part).toMatchObject({
        ...{ state: "open", can_ask_shop: false },
        money: { decision: "loss_to_shop", order: { share: { amount_xof: 0, state: "none", reasons: [] } } },
      });
      expect(part).not.toHaveProperty("resolution");
      // What it was told of its part is a step of its own, while the case goes on.
      expect(stepsOf(part).at(-1)).toEqual(["shop_message", TOLD.shop_bears]);
      expect(await offeredOn(world, author, id)).toEqual({
        loss: { ...NOTHING, amount_xof: 5_000, lost_xof: 5_000 },
      });
      // What the shop bears is settled, for it: its case is over, and holds nothing.
      const theirs = await shopsOf(world, owner, shop);
      expect(theirs).toMatchObject({
        ...{ state: "resolved", decision: { outcome: "loss_to_shop", not_paid_xof: 10_000 } },
      });
      expect(theirs).not.toHaveProperty("held_xof");
      expect(await world.payment(order)).toMatchObject({ state: "reversed", trouble: "taken_back" });

      world.clock.advance(MINUTE);
      await settledOn(world, its, id, "loss");
      const over = await studioCase(world, author, id);
      expect(over).toMatchObject({
        ...{ state: "resolved", resolution: { decision: "loss_to_shop", rest_lost: true, message: TOLD.loss } },
        money: { decision: "loss_to_shop", corrections: [{ kind: "loss" }, { kind: "shop_bears" }] },
      });
      // Support reads neither correction, and that it was shared.
      const helped = await studioCase(world, await someone(world, "support"), id);
      expect(helped["resolution"]).toMatchObject({ decision: "loss_to_shop", rest_lost: true });
      expect(helped["money"]).not.toHaveProperty("corrections");
      expect(stepsOf(over).slice(-2)).toEqual([
        ["shop_message", TOLD.shop_bears],
        ["resolved", TOLD.loss],
      ]);
      expect(await shopsOf(world, owner, shop)).toMatchObject({
        ...{ state: "resolved", decision: { outcome: "loss_to_shop", message: TOLD.shop_bears, not_paid_xof: 10_000 } },
      });
      expect((await journal(world, payment.debit)).slice(-2)).toEqual([
        "taken_back_borne_by_shop 10000",
        "taken_back_lost 5000",
      ]);
      expect(await world.payment(order)).toMatchObject({ trouble: null });
    }),
  );
  it(
    "as a debt once it was paid, which a case of its own follows until the partner says that it's back (FQ128)",
    trial(async (world) => {
      const its = await paidOut(world);
      const { payment, shop, owner } = its;
      const pair = { author: await someone(world, "finance"), approver: its.admin };
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, pair.author, payment.id);
      expect(await offeredOn(world, pair.author, id)).toEqual({
        shop_bears: { ...NOTHING, amount_xof: 15_000, shop_owes_xof: 15_000 },
        loss: { ...NOTHING, amount_xof: 15_000, lost_xof: 15_000 },
      });
      await settledOn(world, pair, id, "shop_bears");
      const debt = await debtOf(world, payment.debit);
      expect(debt).toMatchObject({ owed: 15_000, left: 15_000, over: false });
      expect(debt.follows).not.toBe(id);
      expect(await studioCase(world, pair.author, id)).toMatchObject({
        ...{ state: "resolved", resolution: { decision: "loss_to_shop" } },
        money: { decision: "loss_to_shop", debt: { reference: debt.reference, owed_xof: 15_000 } },
      });
      // Nothing more may be decided of who bears it, on either.
      const following = await studioCase(world, pair.author, debt.follows);
      expect(following).toMatchObject({ state: "open", money: { debt: { left_xof: 15_000 } } });
      for (const absent of ["correction_options", "corrections"])
        expect(following["money"], absent).not.toHaveProperty(absent);
      expect(await refusal(proposingOn(world, pair.author, debt.follows, "loss", following["version"]))).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
      // It owes that money, which was paid to it: nothing of it is « non versé ».
      const theirs = await shopsOf(world, owner, shop);
      expect(theirs).toMatchObject({
        ...{ decision: { outcome: "loss_to_shop", message: TOLD.shop_bears }, can_appeal: true, can_add: true },
        debt: { reference: debt.reference, owed_xof: 15_000, left_xof: 15_000 },
      });
      expect(theirs["decision"]).not.toHaveProperty("not_paid_xof");
      expect(await branchMoney(world, owner, shop)).toMatchObject({
        ...{ to_return_xof: 15_000, paid_out_xof: 15_000, to_give_back_xof: 0, blocked_xof: 0 },
        debts: [{ reference: debt.reference, left_xof: 15_000 }],
      });

      await world.plays.repay(debt.reference, shop.merchant, 15_000);
      await world.pass(MINUTE);
      expect(await debtOf(world, payment.debit)).toMatchObject({ left: 0, over: true });
      expect(await studioCase(world, pair.author, debt.follows)).toMatchObject({ state: "resolved" });
      expect(await shopsOf(world, owner, shop)).toMatchObject({ state: "resolved", can_add: false });
      expect((await journal(world, payment.debit)).slice(-2)).toEqual([
        "taken_back_borne_by_shop 15000",
        "debt_returned 15000",
      ]);
      await nextDay(world);
      expect((await differencesOf(world)).filter(({ settled }) => !settled)).toEqual([]);
    }),
  );
  it(
    "as a debt for its part, whose own case then reads what becomes of the rest",
    trial(async (world) => {
      const its = await paidOut(world, 10_000);
      const pair = { author: await someone(world, "finance"), approver: its.admin };
      await takenBackOnStatement(world, its.payment);
      const id = await recoveryOf(world, pair.author, its.payment.id);
      expect(await offeredOn(world, pair.author, id)).toMatchObject({
        shop_bears: { shop_loses_xof: 0, shop_owes_xof: 10_000, left_xof: 5_000 },
      });
      await settledOn(world, pair, id, "shop_bears");
      expect(await studioCase(world, pair.author, id)).toMatchObject({ state: "open", money: { debt: {} } });
      const { follows } = await debtOf(world, its.payment.debit);
      const before = await studioCase(world, pair.author, follows);
      await settledOn(world, pair, id, "loss");
      expect(await studioCase(world, pair.author, id)).toMatchObject({ state: "resolved" });
      // It shows the same money and words: its version says that they moved.
      expect(await studioCase(world, pair.author, follows)).toMatchObject({
        ...{ state: "open", version: Number(before["version"]) + 1, money: { debt: { left_xof: 10_000 } } },
      });
    }),
  );
  it(
    "and it may contest its part while the case goes on for the rest: Studio reads it as « Contesté »",
    trial(async (world) => {
      const its = await saleAt(world, 10_000);
      const { payment, shop, owner, author, approver } = its;
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      await settledOn(world, its, id, "shop_bears");
      const side = (await shopsOf(world, owner, shop))["id"] as string;
      const appeal = { statement: "Le client est reparti avec le ventilateur." };
      readAs("appealBranchCase", await send(world, owner, `${casesPath(shop)}/${side}/appeal`, appeal));
      const appealed = async () =>
        (
          (await answered(world, author, "listStudioSupportCases", `${studioPath}?state=appealed&limit=100`))[
            "items"
          ] as Json[]
        ).map((one) => one["id"]);
      expect(await studioCase(world, author, id)).toMatchObject({ state: "appealed" });
      expect(await appealed()).toContain(id);
      const answer = { message: "Nous avons revu le dossier.", reason: "Relu avec le partenaire." };
      await studioStep(world, approver, id, "shop-appeal-answers", answer);
      expect(await studioCase(world, author, id)).toMatchObject({ state: "open" });
      expect(await appealed()).not.toContain(id);
      expect(Object.keys(await offeredOn(world, author, id))).toEqual(["loss"]);
    }),
  );
  it.each(["supplied_as_agreed", "given_back"] as const)(
    "and what its buyer's report then decides is the payment's last word: %s",
    (decision) =>
      trial(async (world) => {
        const its = await paidOut(world, 10_000);
        const pair = { author: await someone(world, "finance"), approver: its.admin };
        const { caseId } = await answeredCase(world, its);
        await takenBackOnStatement(world, its.payment);
        const id = await recoveryOf(world, pair.author, its.payment.id);
        await settledOn(world, pair, id, "shop_bears");
        await world.pass(HOUR);
        const preview = await previewed(world, its.admin, caseId);
        const ends = decidingCase(preview, decision, decision === "given_back" ? { product: "returned" } : {});
        expect(await studioStep(world, its.admin, caseId, "decision", ends)).toMatchObject({ money: { decision } });
        expect(await moneyOf(world, pair.author, id)).toMatchObject({ decision });
        await world.pass(HOUR);
        await settledOn(world, pair, id, "loss");
        expect(await moneyOf(world, pair.author, id)).toMatchObject({ decision: "loss_to_shop" });
      })(),
  );
  it(
    "and it may contest that, once: Mon Bro answers it, and no money moves (FQ128)",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, shop, owner, author, approver } = its;
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      await settledOn(world, its, id, "shop_bears");
      const before = await journal(world, payment.debit);
      const side = (await shopsOf(world, owner, shop))["id"] as string;
      const path = `${casesPath(shop)}/${side}/appeal`;
      const appeal = { statement: "Le client est reparti avec le ventilateur." };
      expect(readAs("appealBranchCase", await send(world, owner, path, appeal))).toMatchObject({
        ...{ state: "appealed", can_appeal: false, appeal: { statement: appeal.statement } },
      });
      expect(await refusal(send(world, owner, path, appeal))).toEqual([409, "STATE_CONFLICT"]);
      // The payment's page says that it goes on, as the queue does.
      const linked = async () =>
        (await answered(world, author, "getStudioPayment", `/v1/studio/payments/${payment.id}`))["recovery_case"];
      expect(await studioCase(world, author, id)).toMatchObject({ state: "appealed" });
      expect(await linked()).toMatchObject({ id, resolved: false });
      const answer = { message: "Nous avons revu le dossier.", reason: "Relu avec le partenaire." };
      expect(await studioStep(world, approver, id, "shop-appeal-answers", answer)).toMatchObject({
        shop: { appeal: { answer: answer.message } },
      });
      expect(await shopsCase(world, owner, shop, side)).toMatchObject({
        ...{ state: "resolved", appeal: { answer: answer.message }, decision: { outcome: "loss_to_shop" } },
      });
      expect(await linked()).toMatchObject({ id, resolved: true });
      expect(await journal(world, payment.debit)).toEqual(before);
    }),
  );
});

describe("nobody bears it (spec §17; T42, T43)", () => {
  it(
    "and the sale's share is its shop's again, once Mon Bro has put that money back at the partner (FQ149)",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, shop, owner, author, approver } = its;
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      expect(await shareOf(world, author, payment.id)).toMatchObject({ state: "held", reasons: ["payment_reversed"] });
      await settledOn(world, its, id, "loss");
      expect(await studioCase(world, author, id)).toMatchObject({
        ...{ state: "resolved", resolution: { decision: "loss_not_to_shop", message: TOLD.loss } },
        money: { decision: "loss_not_to_shop", order: { share: { amount_xof: 15_000 } } },
      });
      expect(await shareOf(world, author, payment.id)).toMatchObject({
        ...{ amount_xof: 15_000, state: "held", reasons: ["loss_to_cover"] },
      });
      const theirs = await shopsOf(world, owner, shop);
      expect(theirs).toMatchObject({
        ...{ state: "resolved", can_appeal: false, decision: { outcome: "loss_not_to_shop", message: TOLD.loss } },
      });
      expect(theirs).not.toHaveProperty("held_xof");
      expect((await journal(world, payment.debit)).at(-1)).toBe("taken_back_lost 15000");
      await world.pass(PAYABLE);
      await prepare(world);
      expect(await payoutsOf(world, shop)).toEqual([]);
      await putIn(world, its, 15_000);
      await world.pass(6 * HOUR);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      await sendNow(world, approver, [payout.id]);
      await world.pass(HOUR);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", amount: 15_000 });
    }),
  );
  it(
    "after its payout, whose shop keeps what it was paid",
    trial(async (world) => {
      const its = await paidOut(world);
      const pair = { author: await someone(world, "finance"), approver: its.admin };
      await takenBackOnStatement(world, its.payment);
      const id = await recoveryOf(world, pair.author, its.payment.id);
      await settledOn(world, pair, id, "loss");
      expect(await studioCase(world, pair.author, id)).toMatchObject({ state: "resolved" });
      const theirs = await shopsOf(world, its.owner, its.shop);
      expect(theirs).toMatchObject({ decision: { outcome: "loss_not_to_shop" }, can_appeal: false });
      expect(theirs).not.toHaveProperty("debt");
      const [{ owed }] = await world.sql<[{ owed: number }]>`SELECT count(*)::int AS owed FROM app.shop_debt`;
      expect(owed).toBe(0);
    }),
  );
  it(
    "of a second debit that paid for no sale: a loss is all there is, and no shop reads of it",
    trial(async (world) => {
      const order = await world.order();
      await world.start(order);
      const [first] = await world.payments(order);
      await world.plays.play("collection", first?.reference ?? "", "debited_twice");
      await world.pass(10 * MINUTE);
      const twin = (await world.payments(order)).find(({ repeats }) => repeats !== null);
      if (twin === undefined) throw new Error("no second debit");
      const pair = { author: await someone(world, "finance"), approver: await someone(world, "admin") };
      await takenBackOnStatement(world, twin);
      const id = await recoveryOf(world, pair.author, twin.id);
      expect(await offeredOn(world, pair.author, id)).toEqual({
        loss: { ...NOTHING, amount_xof: 15_000, lost_xof: 15_000 },
      });
      await settledOn(world, pair, id, "loss");
      const over = await studioCase(world, pair.author, id);
      expect(over).toMatchObject({ state: "resolved", money: { decision: "loss_not_to_shop" } });
      expect(over).not.toHaveProperty("shop");
      expect((await world.payments(order))[0]).toMatchObject({ state: "confirmed", pays: true });
    }),
  );
});

describe("two people, and exactly what was shown (T1, T7, T24, T43, T54; FQ127)", () => {
  it(
    "is refused to its author, to support, at another version, under another body, and once it's decided",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, author, approver, owner, buyer } = its;
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      const { version } = await studioCase(world, author, id);
      const at = Number(version);
      expect(await refusal(proposingOn(world, author, id, "loss", at + 1))).toEqual([409, "VERSION_CONFLICT"]);
      expect(await refusal(proposingOn(world, author, id, "partner_fee", at))).toEqual([422, "INVALID_REQUEST"]);
      for (const who of [owner, buyer])
        expect(await refusal(proposingOn(world, who, id, "loss", at))).toEqual([403, "FORBIDDEN"]);
      expect(await refusal(proposingOn(world, author, "cas_nowhere", "loss", at))).toEqual([404, "NOT_FOUND"]);

      const key = randomUUID();
      const first = readAs("proposeStudioCaseCorrection", await proposingOn(world, author, id, "loss", at, { key }));
      const [waiting] = (first["money"] as Json)["corrections"] as [Json];
      const again = readAs("proposeStudioCaseCorrection", await proposingOn(world, author, id, "loss", at, { key }));
      expect((again["money"] as Json)["corrections"]).toEqual([waiting]);
      const changed = proposingOn(world, author, id, "loss", at, { key, told: "Autre chose." });
      expect(await refusal(changed)).toEqual([409, "IDEMPOTENCY_MISMATCH"]);
      // One at a time.
      expect(await refusal(proposingOn(world, approver, id, "shop_bears", at + 1))).toEqual([409, "STATE_CONFLICT"]);

      const mine = await deciding(world, author, waiting["id"], "approve");
      expect([mine.statusCode, mine.json<Json>()]).toMatchObject([403, { code: "FORBIDDEN", param: "decision" }]);
      expect(await refusal(deciding(world, await support(world), waiting["id"], "approve"))).toEqual([
        403,
        "FORBIDDEN",
      ]);
      expect(await refusal(deciding(world, approver, waiting["id"], "approve", 2))).toEqual([409, "VERSION_CONFLICT"]);
      // Its author may take it back, and another may be proposed.
      const kept = await journal(world, payment.debit);
      expect(await decided(world, author, waiting["id"], "refuse")).toMatchObject({ state: "refused", version: 2 });
      expect(await refusal(deciding(world, approver, waiting["id"], "approve", 2))).toEqual([409, "STATE_CONFLICT"]);
      expect(Object.keys(await offeredOn(world, author, id))).toEqual(["shop_bears", "loss"]);
      expect(await journal(world, payment.debit)).toEqual(kept);
      await settledOn(world, its, id, "shop_bears");
      const { version: last } = await studioCase(world, author, id);
      expect(await refusal(proposingOn(world, author, id, "loss", last))).toEqual([409, "STATE_CONFLICT"]);
      // Nobody else can end one by hand.
      expect(await studioStep(world, approver, id, "resolution", resolution())).toMatchObject({
        code: "STATE_CONFLICT",
      });
    }),
  );
  it(
    "no longer holds once a decision for its buyer took the share: approving it moves nothing",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, author, approver, owner, shop } = its;
      const { caseId } = await answeredCase(world, { ...its, admin: approver });
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      // The report beside it doesn't come first: either may be settled before the other.
      expect((await offeredOn(world, author, id))["loss"]).toMatchObject({
        frees: [{ share_xof: 15_000, still_held_by: ["dispute", "loss_to_cover"] }],
      });
      const waiting = await proposedOn(world, author, id, "shop_bears");
      const ends = decidingCase(await previewed(world, approver, caseId), "given_back", { product: "returned" });
      expect(await studioStep(world, approver, caseId, "decision", ends)).toMatchObject({ state: "resolved" });
      const entries = await journal(world, payment.debit);
      // Read as it is now, before anyone writes so.
      expect(await moneyOf(world, approver, id)).toMatchObject({ corrections: [{ state: "outdated" }] });
      expect(await refusal(deciding(world, approver, waiting["id"], "approve"))).toEqual([409, "PREVIEW_STALE"]);
      await world.work();
      expect(await studioCase(world, author, id)).toMatchObject({
        ...{ state: "resolved", money: { corrections: [{ id: waiting["id"], state: "outdated" }] } },
      });
      expect(await refusal(deciding(world, approver, waiting["id"], "approve", 2))).toEqual([409, "PREVIEW_STALE"]);
      expect(await journal(world, payment.debit)).toEqual(entries);
      expect(await shopsOf(world, owner, shop)).toMatchObject({ decision: { outcome: "closed" } });
    }),
  );
  it.each(["given_back", "supplied_as_agreed"] as const)(
    "leaves its buyer's report to be decided, which then moves nothing more: %s",
    (decision) =>
      trial(async (world) => {
        const its = await saleAt(world);
        const { payment, author, approver, buyer } = its;
        const { caseId } = await answeredCase(world, { ...its, admin: approver });
        await takenBackOnStatement(world, payment);
        await settledOn(world, its, await recoveryOf(world, author, payment.id), "shop_bears");
        const entries = await journal(world, payment.debit);
        const preview = await previewed(world, approver, caseId);
        for (const end of preview["ends"] as Json[])
          expect(end).toMatchObject({ refund_xof: 0, shop_loses_xof: 0, shop_owes_xof: 0 });
        expect(
          await studioStep(
            world,
            approver,
            caseId,
            "decision",
            decidingCase(preview, decision, decision === "given_back" ? { product: "returned" } : {}),
          ),
        ).toMatchObject({
          state: "resolved",
        });
        await world.pass(HOUR);
        expect(await journal(world, payment.debit)).toEqual(entries);
        const mine = await myCase(world, buyer, caseId);
        silentAbout(mine, TOLD.shop_bears, WHY, NOTE);
      })(),
  );
  it(
    "is decided once, whichever of two answers comes first, and beside its buyer's report decided meanwhile (T24)",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, author, approver } = its;
      const second = await someone(world, "admin");
      const { caseId } = await answeredCase(world, { ...its, admin: approver });
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      const waiting = await proposedOn(world, author, id, "shop_bears");
      const ends = decidingCase(await previewed(world, approver, caseId), "given_back", { product: "returned" });
      const { version } = await studioCase(world, approver, caseId);
      const answers: [number, string][] = [];
      const says = async (answer: ReturnType<typeof deciding>) => {
        const { statusCode, body } = await answer;
        answers.push([statusCode, (JSON.parse(body) as { code?: string }).code ?? ""]);
      };
      const held = (tx: TransactionSql) => tx`SELECT 1 FROM app.support_case WHERE id = ${id} FOR UPDATE`;
      await inTurn(world, held, [
        () => says(deciding(world, approver, waiting["id"], "approve")),
        () => says(deciding(world, second, waiting["id"], "refuse")),
      ]);
      expect(answers).toEqual([
        [201, ""],
        [409, "VERSION_CONFLICT"],
      ]);
      const late = await send(world, approver, `${studioPath}/${caseId}/decision`, ends, { version: Number(version) });
      expect([late.statusCode, late.json<Json>()["code"]]).toEqual([409, "PREVIEW_STALE"]);
      expect((await journal(world, payment.debit)).filter((line) => line.startsWith("taken_back_borne"))).toHaveLength(
        1,
      );
    }),
  );
  it(
    "is read by whoever may still settle it: not by one who left finance, whose sent key answers without it (T9)",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, author, approver } = its;
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      await proposedOn(world, author, id, "shop_bears");
      const { version } = await studioCase(world, approver, id);
      const key = randomUUID();
      const once = async () =>
        readAs(
          "updateStudioSupportCase",
          await send(
            world,
            approver,
            `${studioPath}/${id}/actions`,
            { action: "take" },
            { key, version: Number(version) },
          ),
        )["money"] as Json;
      expect(await once()).toMatchObject({ correction_options: [], corrections: [{ shop_message: TOLD.shop_bears }] });
      await world.sql.begin(async (tx) => {
        await tx`UPDATE app.studio_role SET revoked_at = ${OPENED} WHERE user_id = ${approver}`;
        await tx`INSERT INTO app.studio_role (id, user_id, role, granted_at)
                 VALUES (${randomId("srl")}, ${approver}, 'support', ${OPENED})`;
      });
      const again = await once();
      for (const absent of ["correction_options", "options_wait_for", "corrections"])
        expect(again, absent).not.toHaveProperty(absent);
      expect(again).toHaveProperty("received_xof");
      silentAbout(again, TOLD.shop_bears, WHY);
    }),
  );
  it(
    "is of a payment taken back alone: any other case has nothing to settle so",
    trial(async (world) => {
      const its = await saleAt(world);
      const { author, approver } = its;
      const { caseId } = await answeredCase(world, { ...its, admin: approver });
      const { version, money } = await studioCase(world, author, caseId);
      for (const absent of ["correction_options", "corrections"]) expect(money, absent).not.toHaveProperty(absent);
      expect(await refusal(proposingOn(world, author, caseId, "loss", version))).toEqual([409, "STATE_CONFLICT"]);
    }),
  );
  it(
    "stands while the partner is asked about its payout: it's approved once that answered, or refused meanwhile (ADR-077)",
    trial(async (world) => {
      const its = await paidOut(world);
      const { payment, admin, payout } = its;
      const author = await someone(world, "finance");
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      const waiting = await proposedOn(world, author, id, "shop_bears");
      await world.hint({ reference: payout.reference }, "payout");
      expect(await moneyOf(world, admin, id)).toMatchObject({
        ...{ correction_options: [], options_wait_for: { kind: "payout", id: payout.id } },
        corrections: [{ state: "proposed", can_approve: false }],
      });
      expect(await refusal(deciding(world, admin, waiting["id"], "approve"))).toEqual([409, "STATE_CONFLICT"]);
      await world.pass(10 * MINUTE);
      const money = await moneyOf(world, admin, id);
      expect(money).toMatchObject({ corrections: [{ id: waiting["id"], state: "proposed", can_approve: true }] });
      expect(money).not.toHaveProperty("options_wait_for");
      await world.hint({ reference: payout.reference }, "payout");
      expect(await decided(world, author, waiting["id"], "refuse")).toMatchObject({ state: "refused" });
    }),
  );
  it(
    "waits for a payout that a statement of its day lacks, until that difference is settled (S12)",
    trial(async (world) => {
      const its = await paidOut(world);
      const { payment, admin, payout } = its;
      const pair = { author: await someone(world, "finance"), approver: admin };
      const [row] = await world.sql<{ theirs: string }[]>`
        SELECT provider_reference AS theirs FROM app.payout WHERE id = ${payout.id}`;
      await world.plays.misstate(row?.theirs ?? "", "payout", null);
      await takenBackOnStatement(world, payment);
      await nextDay(world);
      const differs = await open(world);
      expect(differs).toMatchObject({ movement: "payout", kind: "ours_only" });
      const id = await recoveryOf(world, pair.author, payment.id);
      const { money, version } = await studioCase(world, pair.author, id);
      expect(money).toMatchObject({
        ...{ correction_options: [], options_wait_for: { kind: "payout", id: payout.id, reference: payout.reference } },
      });
      expect(await refusal(proposingOn(world, pair.author, id, "shop_bears", version))).toEqual([
        409,
        "STATE_CONFLICT",
      ]);
      await correct(world, pair, differs.id, "keep_ours");
      expect(await offeredOn(world, pair.author, id)).toMatchObject({ shop_bears: { shop_owes_xof: 15_000 } });
    }),
  );
  it(
    "waits while the partner is asked about that payment again, whose last word may be that it stands",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, author, approver } = its;
      await takenBackOnStatement(world, payment);
      const id = await recoveryOf(world, author, payment.id);
      const waiting = await proposedOn(world, author, id, "shop_bears");
      await world.hint(payment);
      await world.work();
      const asked = await moneyOf(world, approver, id);
      expect(asked).toMatchObject({
        ...{ correction_options: [], corrections: [{ state: "proposed", can_approve: false }] },
        options_wait_for: { kind: "payment", id: payment.id, reference: payment.reference },
      });
      expect(await refusal(deciding(world, approver, waiting["id"], "approve"))).toEqual([409, "STATE_CONFLICT"]);
      await world.pass(10 * MINUTE);
      expect(await decided(world, approver, waiting["id"], "approve")).toMatchObject({ state: "approved" });
      expect((await journal(world, payment.debit)).at(-1)).toBe("taken_back_borne_by_shop 15000");
    }),
  );
  it(
    "waits while the partner says otherwise of that payment (F13)",
    trial(async (world) => {
      const its = await saleAt(world);
      const { payment, author } = its;
      await takenBack(world, payment);
      // Its statement leaves out that it took it back: a message alone says so.
      await world.plays.misstate(payment.theirs ?? "", "reversal", null);
      for (let day = 0; day < 3; day += 1) await nextDay(world);
      const [differs] = (await differencesOf(world)).filter(({ settled }) => !settled);
      expect(differs).toBeDefined();
      const id = await recoveryOf(world, author, payment.id);
      const { version, money } = await studioCase(world, author, id);
      expect(money).toMatchObject({
        ...{ correction_options: [], corrections: [] },
        options_wait_for: { kind: "payment", id: payment.id, reference: payment.reference },
      });
      expect(await refusal(proposingOn(world, author, id, "loss", version))).toEqual([409, "STATE_CONFLICT"]);
      // A manager of the shop's reads the same as its owner, who bears nothing yet.
      const manager = await staff(world, its.shop, "manager");
      expect(await shopsOf(world, manager, its.shop)).toMatchObject({ state: "open", held_xof: 15_000 });
    }),
  );
});
