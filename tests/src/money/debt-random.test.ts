// Decisions for buyers before, while and after their shops are paid, in any order (T34, T38 to T42; F10, F14; FQ126,
// FQ128; docs/plans/stage-4-paid-decisions.md). Buyers report their sales, finance sends payouts, Studio asks the shops
// and decides, shops give back what they owe in parts, and the partner takes payments back, while it answers payouts and
// refunds in every way it can. At each step the shops read what they owe, and in the end every franc is somewhere: a
// buyer given their money back has it once, their shop has none of it left, no refund left before its shop's money, and
// no decision taken while a payout was on its way still waits.
//
// The simulated partner holds the truth here, so its books are compared with ours after each run (./payment-world.ts).
// Each run is drawn from its number, so one that fails is played again by it: `DEBT_RUNS=17-17`.
import { randomUUID } from "node:crypto";
import type { OutcomeName } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { answerShop, deciding, previewed, report, staff, studioCase, studioStep } from "../support/money-cases.ts";
import { ask, people, readAs, someone, type Json } from "./asks.ts";
import { drawn } from "./drawn.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, trialOn, type PaymentWorld } from "./payment-world.ts";
import { paidShop, payoutsOf, prepare, preview, send, sold, type PaidShop } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
// The preparation reads every shop, and each run starts its clock again: the next one finds no other's sales.
afterEach(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
});
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const [FROM = 1, TO = 6] = (process.env["DEBT_RUNS"] ?? "1-6").split("-").map(Number);
/** How the runs' decisions ended: runs that never make a shop owe would prove nothing. */
const ends = new Map<string, number>();
const count = (what: string) => ends.set(what, (ends.get(what) ?? 0) + 1);

/** How the partner answers, from what it does best to what it does worst: each settles in the end. */
const REFUNDS: readonly OutcomeName[] = [
  ...(["success", "success", "refused", "declined", "silent_then_success", "silent_then_refused"] as const),
  ...(["late_success", "two_days", "never_received", "messages_disagree", "bare_message", "no_message"] as const),
];
const PAYOUTS: readonly OutcomeName[] = [...REFUNDS, "success", "success", "account_closed"];
/** Those it says nothing of at once, so that a decision may be made meanwhile. */
const SLOW: readonly OutcomeName[] = [
  ...(["silent_then_success", "silent_then_refused", "late_success", "two_days"] as const),
  ...(["never_received", "messages_disagree", "bare_message", "no_message"] as const),
];

interface Debt {
  readonly order: string;
  readonly reference: string;
  readonly merchant: string;
  readonly branch: string;
  readonly left: number;
  readonly owed: number;
}
/** What the shops still owe. */
const debtsOf = async (world: PaymentWorld): Promise<Debt[]> => [
  ...(await world.sql<Debt[]>`
    SELECT o.id AS "order", s.reference, b.merchant_id AS merchant, b.id AS branch, s.owed_xof::int AS owed,
           s.owed_xof::int - coalesce((SELECT sum(r.returned_xof)::int FROM app.shop_debt_return r WHERE r.debt_id = s.id), 0)
             AS left
    FROM app.shop_debt s JOIN app.debit d ON d.id = s.debit_id JOIN app.paid_order o ON o.id = d.order_id
    JOIN app.branch b ON b.id = o.branch_id WHERE s.returned_at IS NULL ORDER BY o.opened_at, o.id`),
];
/** What each side of a sale has of its money in the end, and what the partner took back of it. */
async function shareOut({ sql: own }: PaymentWorld, order: string) {
  const [its] = await own<{ buyer: number; shop: number; taken: boolean; waits: boolean }[]>`
    SELECT (SELECT coalesce(sum(r.amount_xof), 0)::int FROM app.refund r
            WHERE r.debit_id = o.paid_by AND r.state = 'confirmed') AS buyer,
           (SELECT coalesce(sum(l.amount_xof), 0)::int FROM app.payout_line l JOIN app.payout p ON p.id = l.payout_id
            WHERE l.order_id = o.id AND p.state = 'confirmed')
             - (SELECT coalesce(sum(b.returned_xof), 0)::int FROM app.shop_debt_return b
                JOIN app.shop_debt s ON s.id = b.debt_id WHERE s.debit_id = o.paid_by) AS shop,
           EXISTS (SELECT 1 FROM app.payment y WHERE y.debit_id = o.paid_by AND y.state = 'reversed') AS taken,
           EXISTS (SELECT 1 FROM app.refund r WHERE r.debit_id = o.paid_by
                   AND r.state IN ('due', 'submitted', 'exception')) AS waits
    FROM app.paid_order o WHERE o.id = ${order}`;
  if (its === undefined) throw new Error("no such sale");
  return its;
}

describe("decisions, payouts and what the shops give back, in any order", () => {
  for (let run = FROM; run <= TO; run += 1)
    it(
      `run ${String(run)}`,
      trialOn(sql)(async (world) => {
        const draw = drawn(run * 7_919);
        const [finance, admin] = [await someone(world, "finance"), await someone(world, "admin")];
        const first = await paidShop(world);
        const shops = [first, await paidShop(world, { of: first }), await paidShop(world)];
        const owners = new Map<string, string>();
        for (const shop of [shops[0], shops[2]])
          if (shop !== undefined) owners.set(shop.merchant, await staff(world, shop, "owner"));
        const ownerOf = (shop: PaidShop) => owners.get(shop.merchant) ?? "";

        type Sale = Awaited<ReturnType<typeof sold>> & { readonly shop: PaidShop; caseId?: string; decision?: string };
        const sales: Sale[] = [];
        const sells = async () => {
          const shop = draw.one(shops);
          const sale: Sale = { ...(await sold(world, shop, draw.one([4_000, 9_000, 15_000]))), shop };
          sales.push(sale);
          return sale;
        };
        /** Finance sends all that's ready. */
        const sends = async () => {
          const ready = (await payoutsOf(world)).filter(({ state }) => state === "preparing");
          if (ready.length === 0) return;
          const read = await preview(
            world,
            finance,
            ready.map(({ id }) => id),
          );
          if ((read["payouts"] as Json[]).length > 0)
            expect((await send(world, finance, read["preview_id"])).statusCode).toBe(201);
        };
        const reports = async (sale: Sale) => {
          if (sale.caseId !== undefined) return;
          if ((await world.payment(sale.order)).state !== "confirmed") return;
          sale.caseId = (await report(world, sale.buyer, sale.payment.id, "defective"))["id"] as string;
        };
        /** The shop is asked, and answers or lets its two days go. */
        const hears = async (sale: Sale, answers: boolean) => {
          const { caseId, shop } = sale;
          if (caseId === undefined || sale.decision !== undefined) return;
          if ((await studioCase(world, admin, caseId))["can_ask_shop"] !== true) return;
          world.clock.advance(MINUTE);
          await studioStep(world, admin, caseId, "shop-messages", { text: "Que s'est-il passé ?", question: true });
          if (!answers) return;
          const [side] = await world.sql<[{ id: string }]>`SELECT id FROM app.branch_case WHERE case_id = ${caseId}`;
          world.clock.advance(MINUTE);
          await answerShop(world, ownerOf(shop), shop, side.id, { text: "Il était neuf." });
        };
        /** Studio decides, as it previews it: whatever is open, for the buyer rather than the shop. */
        const decides = async (sale: Sale) => {
          const { caseId, order } = sale;
          if (caseId === undefined || sale.decision !== undefined) return;
          world.clock.advance(MINUTE);
          const read = await previewed(world, admin, caseId);
          const open = (read["ends"] as Json[]).map(({ decision }) => decision as "supplied_as_agreed" | "given_back");
          const decision = draw.chance(0.85) ? open.at(-1) : open[0];
          if (decision === undefined || (decision === "supplied_as_agreed" && !draw.chance(0.2))) return;
          const end = (read["ends"] as Json[]).find((one) => one["decision"] === decision);
          const body = deciding(read, decision, decision === "given_back" ? { product: "returned" } : {});
          const done = await studioStep(world, admin, caseId, "decision", body);
          sale.decision = decision;
          if (end?.["waits_for_payout"] === true) {
            // Nothing moves yet: neither side reads anything of it.
            expect(done).toMatchObject({ can_decide: false, money: { decision_waiting: "given_back" } });
            expect((await debtsOf(world)).filter((debt) => debt.order === order)).toEqual([]);
            count("waits for a payout");
            return;
          }
          expect(done).toMatchObject({ state: "resolved" });
          // As previewed, to the franc: what the shop owes, and what goes back.
          const owes = (await debtsOf(world)).find((debt) => debt.order === order)?.owed ?? 0;
          expect([order, owes]).toEqual([order, end?.["shop_owes_xof"]]);
          count(decision === "given_back" ? (owes > 0 ? "the shop owes" : "out of its share") : "as agreed");
        };
        const repays = async (whole: boolean) => {
          const debts = await debtsOf(world);
          if (debts.length === 0) return;
          const { reference, merchant, left } = draw.one(debts);
          const part = whole || left < 2 || draw.chance(0.4) ? left : 1 + draw.upTo(left - 2);
          await world.plays.repay(reference, merchant, part);
          await world.pass(0);
          count(part === left ? "all back" : "a part back");
        };
        /** Another refund in place of each the partner refused, as finance has it made. */
        const relaunches = async () => {
          const refused = await world.sql<{ id: string; version: number }[]>`
            SELECT id, version FROM app.refund WHERE state = 'exception' AND trouble = 'refused'`;
          for (const { id, version } of refused) {
            const headers = { "if-match": `"${String(version)}"`, "idempotency-key": randomUUID() };
            const path = `/v1/studio/refunds/${id}/relaunches`;
            const { statusCode } = await ask(world, finance, "POST", path, { reason: "Relancé." }, headers);
            expect([201, 409]).toContain(statusCode);
          }
        };
        /** What each branch reads that it owes: what's left of every debt that isn't whole, and nothing of another branch's. */
        const reads = async () => {
          const debts = await debtsOf(world);
          for (const shop of shops) {
            const path = `/v1/branches/${shop.branch}/finances`;
            const money = readAs("getBranchFinances", await ask(world, ownerOf(shop), "GET", path));
            const its = debts.filter(({ branch }) => branch === shop.branch);
            expect(money["to_return_xof"]).toBe(its.reduce((sum, { left }) => sum + left, 0));
            expect((money["debts"] as Json[]).map(({ reference }) => reference as string).toSorted()).toEqual(
              its.map(({ reference }) => reference).toSorted(),
            );
          }
        };
        /** Finance pays shops whose partner is slow to say so: some of their buyers write before it does, and Studio decides. */
        const onTheWay = async () => {
          for (const merchant of owners.keys()) await world.plays.play("payout", merchant, draw.one(SLOW));
          await sends();
          await world.pass(0);
          for (const one of sales) {
            if (draw.chance(0.6)) await reports(one);
            await hears(one, true);
            if (draw.chance(0.8)) await decides(one);
          }
        };
        const plays = async (kind: "payout" | "refund", outcomes: readonly OutcomeName[]) => {
          if (kind === "payout") await world.plays.play(kind, draw.one(shops).merchant, draw.one(outcomes));
          else await world.plays.play(kind, draw.one(sales).payment.reference, draw.one(outcomes));
        };

        for (let left = 3 + draw.upTo(2); left > 0; left -= 1) await sells();
        await world.pass(2 * DAY + HOUR);
        await prepare(world);
        // Most runs pay some shops first: that's what makes one owe, at once or once the partner has said.
        if (draw.chance(0.4)) await onTheWay();
        else if (draw.chance(0.6)) await sends();
        await world.pass(HOUR);
        const steps = [
          ...["sells", "sends", "sends", "days", "days", "reports", "reports", "reports", "hears", "hears"],
          ...["decides", "decides", "decides", "repays", "repays", "payouts", "refunds", "relaunches", "back"],
          "onTheWay",
        ] as const;
        for (let left = 22 + draw.upTo(10); left > 0; left -= 1) {
          const step = draw.one(steps);
          const sale = draw.one(sales);
          if (step === "sells" && sales.length < 8) await sells();
          if (step === "sends") await sends();
          if (step === "onTheWay") await onTheWay();
          if (step === "reports") await reports(sale);
          // Any that waits for its next step: with eight sales, drawing one would seldom find it.
          if (step === "hears") for (const one of sales) await hears(one, draw.chance(0.7));
          if (step === "decides") for (const one of sales) if (draw.chance(0.6)) await decides(one);
          if (step === "repays") await repays(false);
          if (step === "payouts") await plays("payout", PAYOUTS);
          if (step === "refunds") await plays("refund", REFUNDS);
          if (step === "relaunches") await relaunches();
          if (step === "back" && draw.chance(0.8) && (await world.payment(sale.order)).state === "confirmed") {
            await world.plays.takeBack(sale.payment.theirs ?? "");
            count("taken back");
          }
          await world.pass(step === "days" ? DAY : draw.one([0, 3 * MINUTE, 2 * HOUR]));
          await reads();
        }

        // From here, the partner does all it's asked, and everybody ends what they began.
        for (const merchant of owners.keys()) await world.plays.play("payout", merchant, "success");
        for (const { payment } of sales) await world.plays.play("refund", payment.reference, "success");
        await world.pass(3 * DAY);
        for (const sale of sales) if (sale.decision === undefined) await hears(sale, true);
        for (let rounds = 0; rounds < 40; rounds += 1) {
          for (const sale of sales) await decides(sale);
          await repays(rounds > 25);
        }
        for (let rounds = 0; rounds < 3; rounds += 1) {
          await relaunches();
          await world.pass(DAY);
        }
        await reads();
        expect(await debtsOf(world)).toEqual([]);
        expect([...(await world.sql`SELECT case_id FROM app.waiting_decision WHERE applied_at IS NULL`)]).toEqual([]);
        for (const { order, xof, decision } of sales) {
          const { buyer, shop, taken, waits } = await shareOut(world, order);
          expect([order, waits], "nothing is left to go back").toEqual([order, false]);
          if (decision === "given_back") {
            expect([order, shop], "its shop has none of it left").toEqual([order, 0]);
            // Its buyer has it once: from us, or from the partner that took the payment back.
            if (!taken) expect([order, buyer]).toEqual([order, 15_000]);
          } else {
            expect([order, [0, xof].includes(shop)]).toEqual([order, true]);
            if (!taken) expect([order, buyer]).toEqual([order, 15_000 - xof]);
          }
        }
      }),
    );
  it.runIf(process.env["DEBT_RUNS"] === undefined)("make shops owe, give it back in parts, and decisions wait", () => {
    expect(ends.get("the shop owes") ?? 0).toBeGreaterThan(3);
    expect(ends.get("a part back") ?? 0).toBeGreaterThan(3);
    expect(ends.get("waits for a payout") ?? 0).toBeGreaterThan(1);
  });
});
