// The partner's statements over days when some of what it says is lost, late or wrong (spec §16; F13; T34, T40, T42, T55;
// docs/plans/stage-4-reconciliation.md sections 2 to 5). Shops sell, buyers get their money back, payments are taken back,
// finance sends payouts, the partner takes fees and debits nobody asked for, and finance gives back what may go back of
// those. Its messages are lost for hours, its record is silent for others, and its statements come late, some without a
// line or with another sum in it.
//
// In the end, whatever was lost was told by a statement: our books have every movement of its books, once. And what the
// last statement's balance has more or less than ours is exactly what the differences still open say, to the franc: none
// of them explains nothing, and nothing goes unexplained.
//
// Each run is drawn from its number, so one that fails is played again by it: `STATEMENT_RUNS=17-17`.
import { randomUUID } from "node:crypto";
import { ensurePayouts } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { operator } from "../support/money-cases.ts";
import { answered, people, refusal, type Json } from "./asks.ts";
import { drawn, type Draw } from "./drawn.ts";
import { removeOrders } from "./orders.ts";
import { acts, HOUR, MINUTE, trialOn, type PaymentWorld } from "./payment-world.ts";
import { paidShop, payoutsOf, preview, send } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { compared, nextDay, today } from "./statement-world.ts";

const sql = appSql(8);
// A statement has everything its partner did: what another file left would be in it, and each test starts its clock again.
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

const [FROM = 1, TO = 40] = (process.env["STATEMENT_RUNS"] ?? "1-8").split("-").map(Number);
const DAYS = 6;
/** What the runs came across: runs where nothing goes wrong would prove nothing. */
const met = new Map<string, number>();
const meet = (what: string, times = 1) => void met.set(what, (met.get(what) ?? 0) + times);

/** What the differences still open say the partner's balance has more than ours, or less. */
async function explained({ sql: own }: PaymentWorld): Promise<number> {
  const [row] = await own<[{ xof: number }]>`
    SELECT coalesce(sum(CASE f.direction WHEN 'in' THEN 1 ELSE -1 END * (
             coalesce(f.partner_xof * f.partner_times, 0) - CASE
               -- A debit nobody has explained yet is in our books at what the partner told, whatever was asked.
               WHEN f.movement = 'payment' AND f.ours_recorded IS NOT TRUE THEN coalesce(d.taken_xof, 0)
               WHEN f.ours_recorded THEN f.ours_xof ELSE 0 END)), 0)::float8 AS xof
    FROM app.difference f LEFT JOIN app.payment p ON p.id = f.payment_id LEFT JOIN app.debit d ON d.id = p.debit_id
    WHERE f.settled_at IS NULL`;
  return row.xof;
}

describe("made-up days, each with its statement", () => {
  for (let run = FROM; run <= TO; run += 1) {
    const hears = { messages: true, answers: true };
    it(
      `run ${String(run)}`,
      trialOn(sql)((world) => play(world, run, hears), hears),
      120_000,
    );
  }
  it("some lost, some late, some wrong", () => {
    if (process.env["STATEMENT_RUNS"] !== undefined) return;
    for (const what of [
      ...["a payment told by a statement", "a refund", "a payout", "taken back", "late", "left out", "misstated"],
      ...["ours_only", "partner_only", "amount", "given back"],
    ])
      expect(met.get(what) ?? 0, what).toBeGreaterThan(0);
  });
});

async function play(world: PaymentWorld, run: number, hears: { messages: boolean; answers: boolean }): Promise<void> {
  const draw = drawn(run);
  const shops = [await paidShop(world), await paidShop(world)];
  const admin = await operator(world, "admin");
  await ensurePayouts(world);
  /** How many hours after its end each day's statement comes. */
  const late = new Map<string, number>();
  world.script.statement = (its, day) => {
    const hours = late.get(day) ?? (draw.chance(0.3) ? draw.upTo(40) : 0);
    late.set(day, hours);
    const end = BigInt(Date.parse(`${day}T00:00:00Z`)) * 1000n + BigInt(24 + hours) * BigInt(HOUR) * 1000n;
    if (world.now().epochMicroseconds >= end) return its;
    meet("late");
    return null;
  };
  const open = new Set<string>();
  // The first statement asked for is that of the day of the first payment: what moved before isn't Mon Bro's.
  await world.start(await world.order());
  for (let day = 0; day < DAYS; day += 1) {
    for (let step = 0; step <= 2 + draw.upTo(3); step += 1) {
      hears.messages = !draw.chance(0.35);
      hears.answers = !draw.chance(0.35);
      await act(world, draw, { shops, admin, open });
      await world.pass((1 + draw.upTo(90)) * MINUTE);
      await misstate(world, draw);
    }
    await nextDay(world);
  }
  hears.messages = true;
  hears.answers = true;
  world.script.statement = null;
  await nextDay(world);
  await nextDay(world);

  const last = await compared(world, today(world, -1));
  expect(last).toMatchObject({ compared: true });
  expect((last?.theirs ?? 0) - (last?.ours ?? 0)).toBe(await explained(world));
  const kinds = await world.sql<{ kind: string; n: number }[]>`
    SELECT kind, count(*)::int AS n FROM app.difference GROUP BY kind`;
  for (const { kind, n } of kinds) meet(kind, n);
  const [back] = await world.sql<[{ n: number }]>`SELECT count(*)::int AS n FROM app.refund WHERE state = 'confirmed'`;
  meet("a refund", back.n);
  const told = await world.sql<{ kind: string; n: number }[]>`
    SELECT l.kind, count(*)::int AS n FROM app.partner_message m
    JOIN app.statement_line l ON l.statement_id = m.statement_id AND l.position = m.statement_position GROUP BY l.kind`;
  for (const { kind, n } of told) meet(kind === "collection" ? "a payment told by a statement" : `${kind} told`, n);
}

type Sale = (typeof KINDS)[number];
const KINDS = [
  "start",
  "start",
  "start",
  "end",
  "hand over",
  "hand over",
  "take back",
  "unasked",
  "unasked",
  "give back",
  "give back",
  "fee",
  "send",
] as const;
async function act(
  world: PaymentWorld,
  draw: Draw,
  its: { shops: readonly Awaited<ReturnType<typeof paidShop>>[]; admin: string; open: Set<string> },
): Promise<void> {
  const kind: Sale = draw.one(KINDS);
  const paidOrders = [];
  for (const order of its.open) if ((await world.payments(order)).some(({ pays }) => pays)) paidOrders.push(order);
  if (kind === "start") {
    const shop = draw.one(its.shops);
    const order = await world.order({ branchId: shop.branch, variantId: shop.variant });
    await world.start(order);
    its.open.add(order);
  } else if (kind === "end" || kind === "hand over") {
    if (paidOrders.length === 0) return;
    const order = draw.one(paidOrders);
    its.open.delete(order);
    if (kind === "end") await acts(world, order).end("buyer_cancelled");
    else {
      await acts(world, order).price(draw.chance(0.5) ? 15_000 : 12_000);
      await acts(world, order).handOver();
    }
  } else if (kind === "take back") {
    const rows = await world.sql<{ ref: string }[]>`
      SELECT provider_reference AS ref FROM app.simulated_movement
      WHERE kind = 'collection' AND settles_as = 'confirmed' AND settles_at <= ${micros(world)} AND taken_back_at IS NULL
      ORDER BY settles_at, provider_reference`;
    if (rows.length === 0 || draw.chance(0.5)) return;
    await world.plays.takeBack(draw.one(rows).ref);
    meet("taken back");
  } else if (kind === "unasked") await world.plays.debitUnasked(null, 1_000 * (1 + draw.upTo(9)));
  else if (kind === "give back") await giveBack(world, its.admin);
  else if (kind === "fee")
    await (draw.chance(0.5)
      ? world.plays.charge(100 * (1 + draw.upTo(9)))
      : world.plays.withdraw(1_000 * (1 + draw.upTo(4))));
  else {
    const ready = (await payoutsOf(world)).filter(({ state }) => state === "preparing");
    if (ready.length === 0) return;
    const read = await preview(
      world,
      its.admin,
      ready.map(({ id }) => id),
    );
    const answer = await send(world, its.admin, read["preview_id"]);
    if (answer.statusCode === 201) meet("a payout");
    // Nothing in it could leave, its sales held since it was prepared: it says so and sends nothing.
    else {
      expect(await refusal(Promise.resolve(answer))).toEqual([409, "STATE_CONFLICT"]);
      expect(read["total_xof"]).toBe(0);
    }
  }
}
/** Gives back the first money that may go back, as its difference offers it. */
async function giveBack(world: PaymentWorld, admin: string): Promise<void> {
  const path = "/v1/studio/differences";
  const page = await answered(world, admin, "listStudioDifferences", `${path}?state=open&limit=100`);
  for (const { id } of page["items"] as Json[]) {
    const its = await answered(world, admin, "getStudioDifference", `${path}/${String(id)}`);
    if (its["give_back_xof"] === undefined) continue;
    const headers = { "idempotency-key": randomUUID(), "if-match": `"${String(its["version"])}"` };
    const body = { reason: "Personne ne connaît ce paiement." };
    const back = await answered(
      world,
      admin,
      "giveBackStudioDifference",
      `${path}/${String(id)}/returns`,
      body,
      headers,
    );
    expect(back).toMatchObject({ state: "settled", settled_by: "given_back" });
    meet("given back");
    return;
  }
}
const micros = (world: PaymentWorld) => new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();

/** Its statement of today won't have a line of today's, or has another sum in it. */
async function misstate(world: PaymentWorld, draw: Draw): Promise<void> {
  if (!draw.chance(0.2)) return;
  const at = micros(world);
  const rows = await world.sql<{ ref: string; line: string; xof: number }[]>`
    SELECT m.provider_reference AS ref, m.kind AS line, m.amount_xof::int AS xof FROM app.simulated_movement m
    WHERE m.settles_as = 'confirmed' AND m.settles_at <= ${at} AND m.settles_at >= date_trunc('day', ${at}::timestamptz)
      AND m.kind IN ('collection', 'refund', 'payout')
      AND NOT EXISTS (SELECT 1 FROM app.simulated_misstatement x WHERE x.provider_reference = m.provider_reference)
    ORDER BY m.settles_at, m.provider_reference`;
  if (rows.length === 0) return;
  const { ref, line, xof } = draw.one(rows);
  if (line === "refund" || line === "payout") meet(`a ${line} misstated`);
  const other = draw.chance(0.5) ? null : xof - 500;
  await world.plays.misstate(ref, line, other);
  meet(other === null ? "left out" : "misstated");
}
