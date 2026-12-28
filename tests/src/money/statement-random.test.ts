// The partner's statements over days when some of what it says is lost, late or wrong (spec §16; F13; T34, T40, T42, T55;
// docs/plans/stage-4-reconciliation.md sections 2 to 5, stage-4-off-statement.md). Shops sell, buyers get their money
// back, payments are taken back, finance sends payouts, the partner takes fees and debits nobody asked for, finance gives
// back what may go back of those, and two people correct the rest or refuse to. Its messages are lost for hours, its
// record is silent for others, and its statements come late, some without a line or with another sum in it, which a later
// one may put right, as it may give back money that nothing here explained. Some nights its account changes with no line
// at all, and another night may put it back: two people settle each of them.
//
// In the end, whatever was lost was told by a statement: our books have every movement of its books, once; and money that
// came for nothing of ours went back, or has a difference still open. What the last statement's balance has more or less
// than ours is exactly what the differences still open say, and what two people kept of our side, to the franc: none of
// them explains nothing, and nothing goes unexplained. What a correction said it would do is what it did, and nothing is
// written off that our books don't have more of than the partner.
//
// Each run is drawn from its number, so one that fails is played again by it: `STATEMENT_RUNS=17-17`.
import { randomUUID } from "node:crypto";
import { ensurePayouts, reasonsOf, saleMoney, type StatementLine } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { randomId } from "../random.ts";
import { operator } from "../support/money-cases.ts";
import { moneyOf, offeredOn, proposedOn, type Bears } from "../support/recovery-cases.ts";
import { answered, people, refusal, type Json } from "./asks.ts";
import { attachAnswer, decided, offered, proposed, readDifference } from "./correction-world.ts";
import { drawn, type Draw } from "./drawn.ts";
import { removeOrders } from "./orders.ts";
import { acts, HOUR, MINUTE, trialOn, type PaymentWorld } from "./payment-world.ts";
import { paidShop, payoutsOf, preview, send } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { compared, nextDay, today, withMore } from "./statement-world.ts";

const sql = appSql(8);
// A statement has everything its partner did: what another file left would be in it, and each test starts its clock again.
beforeAll(() => removeOrders(sql));
beforeEach(() => newBooks(sql));
const takeAway = async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql, people.splice(0));
};
afterEach(takeAway);
afterAll(async () => {
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const [FROM = 1, TO = 40] = (process.env["STATEMENT_RUNS"] ?? "1-8").split("-").map(Number);
const DAYS = 7;
/** What the runs came across: runs where nothing goes wrong would prove nothing. */
const met = new Map<string, number>();
const meet = (what: string, times = 1) => void met.set(what, (met.get(what) ?? 0) + times);

/**
 * What the last difference of each movement that a line names says the partner's balance has more than ours, or less: one
 * still open, or one where two people kept our side. What they said is a fee or lost left our books too, and what they
 * said is Mon Bro's own came into them: it's on our side of any later one; one that the partner settled leaves nothing, nor does one where we kept our side and its
 * statements came to say the same. Money nobody asked for that its statements lack is there all the same once two people
 * said so, and still to give back.
 */
async function explained({ sql: own }: PaymentWorld): Promise<number> {
  const [row] = await own<[{ xof: number }]>`
    WITH last AS (
      SELECT DISTINCT ON (f.movement, f.provider_reference) f.*, f.settled_at IS NULL OR (
               f.settled_by = 'correction' AND NOT EXISTS (
                 SELECT 1 FROM app.correction c JOIN app.statement_line l ON l.provider_reference = f.provider_reference
                 WHERE c.difference_id = f.id AND c.state = 'approved' AND c.kind = 'keep_ours'
                   AND l.kind = CASE f.movement WHEN 'payment' THEN 'collection' ELSE f.movement END
                 HAVING sum(CASE l.direction WHEN f.direction THEN l.amount_xof ELSE -l.amount_xof END) = f.ours_xof)
             ) AS counts
      FROM app.difference f WHERE f.movement <> 'off_statement'
      ORDER BY f.movement, f.provider_reference, f.settled_at DESC NULLS FIRST, f.opened_at DESC
    )
    SELECT coalesce(sum(CASE f.direction WHEN 'in' THEN 1 ELSE -1 END * (CASE WHEN f.counts THEN
             coalesce(f.partner_xof * f.partner_times, 0) - CASE
               -- A debit nobody has explained yet is in our books at what the partner told, whatever was asked.
               WHEN f.movement = 'payment' AND f.ours_recorded IS NOT TRUE THEN coalesce(d.taken_xof, 0)
               -- A refund or a payout that two people settled is confirmed, at our sum.
               WHEN f.ours_recorded OR f.settled_at IS NOT NULL THEN coalesce(f.ours_xof, 0) ELSE 0 END ELSE 0 END
             - coalesce(c.amount_xof, 0)
             + coalesce(m.xof, 0))), 0)::float8 AS xof
    FROM last f
    LEFT JOIN app.correction c ON c.difference_id = f.id AND c.state = 'approved'
      AND c.kind IN ('partner_fee', 'loss', 'own_money')
    LEFT JOIN app.payment p ON p.id = f.payment_id LEFT JOIN app.debit d ON d.id = p.debit_id
    -- What its statements still lack of money nobody asked for, though two people said that it's there.
    LEFT JOIN LATERAL (
      SELECT (SELECT coalesce(sum(l.amount_xof), 0) FROM app.statement_line l
              WHERE l.kind = 'collection' AND l.provider_reference = x.provider_reference) - x.ours_xof AS xof
      FROM app.difference x JOIN app.correction c ON c.difference_id = x.id AND c.state = 'approved' AND c.kind = 'keep_ours'
      WHERE x.movement = 'payment' AND f.movement = 'payment' AND x.provider_reference = f.provider_reference
        AND x.id <> f.id AND f.ours_recorded IS NOT TRUE) m ON true`;
  return row.xof;
}
const ENDS = new Map([
  ["open", "open"],
  ["keep_ours", "our side"],
  ["own_money", "Mon Bro's"],
]);
/** What its account began a day with more than it should have, or less, though no line says it. */
interface Night {
  readonly day: string;
  readonly xof: number;
}
/** How each of those nights ended: still open, our side kept, written off, or Mon Bro's own. Nothing else settles one. */
async function endsOf({ sql: own }: PaymentWorld, nights: readonly Night[]) {
  const found = await own<(Night & { readonly end: "open" | "keep_ours" | "partner_fee" | "loss" | "own_money" })[]>`
    SELECT f.provider_reference AS day, (CASE f.direction WHEN 'in' THEN 1 ELSE -1 END * f.partner_xof)::float8 AS xof,
           coalesce(c.kind, f.settled_by, 'open') AS end
    FROM app.difference f LEFT JOIN app.correction c ON c.difference_id = f.id AND c.state = 'approved'
    WHERE f.movement = 'off_statement' ORDER BY f.day`;
  expect(found.map(({ day, xof }) => ({ day, xof }))).toEqual(nights);
  for (const { end } of found) expect(["open", "keep_ours", "partner_fee", "loss", "own_money"]).toContain(end);
  return found;
}
/** What the partner holds less than our books, as its last statement ended; below 0 where it holds more. */
async function heldLess({ sql: own }: PaymentWorld): Promise<number> {
  const [row] = await own<[{ xof: number }]>`
    SELECT (SELECT coalesce(sum(m.change_xof), 0) FROM app.account_move m
            WHERE m.provider = s.provider AND m.environment = s.environment AND (m.side = 'corrected' OR m.day <= s.day)
           )::float8 - s.closing_xof::float8 AS xof
    FROM app.partner_statement s ORDER BY s.day DESC LIMIT 1`;
  return row.xof;
}

/** Its days, drawn from its number. */
const week = (run: number): (() => Promise<void>) => {
  const hears = { messages: true, answers: true };
  return trialOn(sql)((world) => play(world, run, hears), hears);
};

describe("made-up days, each with its statement", () => {
  for (let run = FROM; run <= TO; run += 1) it(`run ${String(run)}`, week(run), 120_000);
  it("some lost, some late, some wrong", async () => {
    if (process.env["STATEMENT_RUNS"] !== undefined) return;
    const all = [
      ...["a payment told by a statement", "a refund", "a payout", "taken back", "late", "left out", "misstated"],
      ...["ours_only", "partner_only", "amount", "given back", "corrected: refused", "corrected: keep_ours"],
      ...["corrected: a fee or a loss", "put right", "brought back", "borne: shop_bears", "borne: loss"],
      ...["changed at night", "changed back", "a night's: open", "a night's: our side", "a night's: written off"],
      ...["a night's: Mon Bro's", "corrected: own_money", "Mon Bro's put in", "Mon Bro's taken out"],
    ];
    const lacking = () => all.filter((what) => (met.get(what) ?? 0) === 0);
    // A run's ids are new each time, and what it comes across with them: until all of it came, others follow.
    for (let run = TO + 1; lacking().length > 0 && run <= 5 * TO; run += 1) {
      await week(run)();
      await takeAway();
      await newBooks(sql);
    }
    expect(lacking()).toEqual([]);
  }, 240_000);
});

async function play(world: PaymentWorld, run: number, hears: { messages: boolean; answers: boolean }): Promise<void> {
  const draw = drawn(run);
  // Of the weeks that follow the first ones, half have each line right: what's in doubt is then settled more often.
  const right = run > TO && draw.chance(0.5);
  const shops = [await paidShop(world), await paidShop(world)];
  const [admin, finance] = [await operator(world, "admin"), await operator(world, "finance")];
  await ensurePayouts(world);
  /** How many hours after its end each day's statement comes. */
  const late = new Map<string, number>();
  world.script.statement = (its, day) => {
    const hours = late.get(day) ?? (draw.chance(0.3) ? draw.upTo(40) : 0);
    late.set(day, hours);
    const end = BigInt(Date.parse(`${day}T00:00:00Z`)) * 1000n + BigInt(24 + hours) * BigInt(HOUR) * 1000n;
    if (world.now().epochMicroseconds >= end) return its === null ? null : withMore(its, broughtBefore(day), of(day));
    meet("late");
    return null;
  };
  /** The lines of its later statements that its books don't have, each under its day. */
  const more: More[] = [];
  const of = (day: string) => more.filter((its) => its.day === day).map(({ line }) => line);
  const nights: Night[] = [];
  const broughtBefore = (day: string) =>
    more
      .filter((its) => its.day < day)
      .reduce((sum, { line }) => sum + (line.direction === "in" ? line.amount : -line.amount), 0) +
    nights.filter((its) => its.day <= day).reduce((sum, { xof }) => sum + xof, 0);
  const open = new Set<string>();
  // The first statement asked for is that of the day of the first payment: what moved before isn't Mon Bro's.
  await world.start(await world.order());
  for (let day = 0; day < DAYS; day += 1) {
    if (draw.chance(0.4)) {
      const back = nights.length > 0 && draw.chance(0.5);
      const xof = back ? -draw.one(nights).xof : draw.one([-1, 1]) * 1_000 * (1 + draw.upTo(4));
      nights.push({ day: today(world), xof });
      meet(back ? "changed back" : "changed at night");
    }
    if (draw.chance(0.5)) await sendReady(world, admin);
    for (let step = 0; step <= 2 + draw.upTo(3); step += 1) {
      hears.messages = !draw.chance(0.35);
      hears.answers = !draw.chance(0.35);
      await act(world, draw, { shops, admin, finance, open, more });
      await world.pass((1 + draw.upTo(90)) * MINUTE);
      if (!right) await misstate(world, draw);
    }
    await nextDay(world);
  }
  hears.messages = true;
  hears.answers = true;
  world.script.statement = async (its, day) =>
    Promise.resolve(its === null ? null : withMore(its, broughtBefore(day), of(day)));
  await nextDay(world);
  await nextDay(world);
  // By now their statements have each taking back.
  for (let left = 2 * (await missing(world)).length; left > 0; left -= 1)
    await bearOne(world, draw, { admin, finance });
  // With every day here and compared, two people may settle most of what's left: half of the time they do.
  for (let left = right || draw.chance(0.5) ? 10 : 0; left > 0; left -= 1) {
    await giveBack(world, admin);
    await correctOne(world, draw, { admin, finance });
    await world.pass(MINUTE);
  }
  await nextDay(world);

  const last = await compared(world, today(world, -1));
  expect(last).toMatchObject({ compared: true });
  const ends = await endsOf(world, nights);
  // What was written off left our books too, and what's Mon Bro's own came into them.
  const left = ends.filter(({ end }) => end === "open" || end === "keep_ours").reduce((sum, { xof }) => sum + xof, 0);
  expect((last?.theirs ?? 0) - (last?.ours ?? 0)).toBe((await explained(world)) + left);
  for (const { end } of ends) meet(`a night's: ${ENDS.get(end) ?? "written off"}`);
  // Money that nobody has said yet whose it is has a way out: a difference that says so, still open.
  const stuck = await world.sql<{ id: string }[]>`
    SELECT d.id FROM app.debit d
    WHERE (SELECT coalesce(sum(app.journal_change(l.account, l.side, l.amount_xof)), 0) FROM app.journal_entry e
           JOIN app.journal_line l ON l.entry_id = e.id
           WHERE e.debit_id = d.id AND l.account = 'unexplained_funds') > 0
      AND NOT EXISTS (SELECT 1 FROM app.payment p JOIN app.difference f ON f.payment_id = p.id
                      WHERE p.debit_id = d.id AND f.movement = 'payment' AND f.settled_at IS NULL)`;
  expect(stuck.map(({ id }) => id)).toEqual([]);
  await borneOrWaits(world, finance);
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

/** A line of the statement of `day` that a test adds to its books'. */
interface More {
  readonly day: string;
  readonly line: StatementLine;
}
type Sale = (typeof KINDS)[number];
const KINDS = [
  "start",
  "start",
  "start",
  "start",
  "start",
  "end",
  "hand over",
  "hand over",
  "hand over",
  "hand over",
  "hand over",
  "take back",
  "take back",
  "unasked",
  "unasked",
  "give back",
  "give back",
  "correct",
  "correct",
  "correct",
  "bear",
  "bear",
  "fee",
  "fee",
  "put in",
  "send",
  "send",
  "send",
  "put right",
  "put right",
] as const;
async function act(
  world: PaymentWorld,
  draw: Draw,
  its: {
    readonly shops: readonly Awaited<ReturnType<typeof paidShop>>[];
    readonly admin: string;
    readonly finance: string;
    readonly open: Set<string>;
    readonly more: More[];
  },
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
    const rows = await world.sql<{ ref: string; sold: boolean }[]>`
      SELECT m.provider_reference AS ref, EXISTS (
               SELECT 1 FROM app.debit d JOIN app.paid_order o ON o.paid_by = d.id
               WHERE d.provider_reference = m.provider_reference AND o.handed_over_at IS NOT NULL) AS sold
      FROM app.simulated_movement m
      WHERE m.kind = 'collection' AND m.settles_as = 'confirmed' AND m.settles_at <= ${micros(world)}
        AND m.taken_back_at IS NULL
      ORDER BY m.settles_at, m.provider_reference`;
    // Of one handed over, more often than not, something is missing.
    const sold = rows.filter((row) => row.sold);
    if (rows.length === 0 || draw.chance(0.5)) return;
    await world.plays.takeBack(draw.one(sold.length > 0 && draw.chance(0.7) ? sold : rows).ref);
    meet("taken back");
  } else if (kind === "unasked") await world.plays.debitUnasked(null, 1_000 * (1 + draw.upTo(9)));
  else if (kind === "give back") await giveBack(world, its.admin);
  else if (kind === "correct") await correctOne(world, draw, its);
  else if (kind === "bear") await bearOne(world, draw, its);
  else if (kind === "put right") await putRight(world, draw, its.more);
  else if (kind === "put in") putIn(world, draw, its.more);
  else if (kind === "fee")
    await (draw.chance(0.5)
      ? world.plays.charge(100 * (1 + draw.upTo(9)))
      : world.plays.withdraw(1_000 * (1 + draw.upTo(4))));
  else await sendReady(world, its.admin);
}
/** Sends the payouts that are ready, all together. */
async function sendReady(world: PaymentWorld, admin: string): Promise<void> {
  const ready = (await payoutsOf(world)).filter(({ state }) => state === "preparing");
  if (ready.length === 0) return;
  const read = await preview(
    world,
    admin,
    ready.map(({ id }) => id),
  );
  const answer = await send(world, admin, read["preview_id"]);
  if (answer.statusCode === 201) meet("a payout");
  // Nothing in it could leave, its sales held since it was prepared: it says so and sends nothing.
  else {
    expect(await refusal(Promise.resolve(answer))).toEqual([409, "STATE_CONFLICT"]);
    expect(read["total_xof"]).toBe(0);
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
interface Two {
  readonly admin: string;
  readonly finance: string;
}
/** One of two people decides what the other proposed before, if anything waits; else proposes one, decided at once or later. */
async function correctOne(world: PaymentWorld, draw: Draw, two: Two): Promise<void> {
  if (draw.chance(0.7) && (await decideOne(world, draw, two))) return;
  if ((await proposeOne(world, draw, two)) && draw.chance(0.6)) await decideOne(world, draw, two);
}
const listed = async (world: PaymentWorld, who: string, state: string): Promise<string[]> => {
  const page = await answered(world, who, "listStudioDifferences", `/v1/studio/differences?state=${state}&limit=100`);
  return (page["items"] as Json[]).map(({ id }) => String(id));
};
async function decideOne(world: PaymentWorld, draw: Draw, { finance }: Two): Promise<boolean> {
  const waiting = await listed(world, finance, "correction_proposed");
  if (waiting.length === 0) return false;
  const { corrections, movement } = await readDifference(world, finance, draw.one(waiting));
  const [its] = corrections as Json[];
  if (its?.["can_approve"] !== true) return false;
  const decision = await decideAsSaid(world, draw, finance, its);
  const kind = its["kind"] === "partner_fee" || its["kind"] === "loss" ? "a fee or a loss" : String(its["kind"]);
  // Written off, what no line says never brings our books below what the partner holds.
  if (movement === "off_statement" && decision === "approve" && kind === "a fee or a loss")
    expect(await heldLess(world)).toBeGreaterThanOrEqual(0);
  meet(`corrected: ${decision === "refuse" ? "refused" : kind}`);
  return true;
}
/**
 * What it said it would do is what it does: each sale it frees is then held by what it said, and by nothing that didn't
 * hold it before.
 */
async function decideAsSaid(world: PaymentWorld, draw: Draw, who: string, its: Json): Promise<"approve" | "refuse"> {
  const decision = draw.chance(0.8) ? "approve" : "refuse";
  const { frees } = its["effect"] as { frees: { sale_id: string; still_held_by: string[] }[] };
  const heldNow = (sale: string) =>
    world.sql.begin(async (tx) => {
      const { own_holds, shop_holds } = await saleMoney(tx, sale, world.now());
      return reasonsOf([...own_holds, ...shop_holds]);
    });
  const before = new Map<string, readonly string[]>();
  for (const { sale_id: sale } of frees) before.set(sale, await heldNow(sale));
  await decided(world, who, its["id"], decision);
  if (decision === "refuse") return decision;
  for (const { sale_id: sale, still_held_by: said } of frees) {
    const held = await heldNow(sale);
    expect([...held].sort()).toEqual([...said].sort());
    // But for a loss, whose sale may then wait for Mon Bro's own money.
    const waits = its["kind"] === "loss" ? ["loss_to_cover"] : [];
    expect([...(before.get(sale) ?? []), ...waits]).toEqual(expect.arrayContaining([...held]));
  }
  return decision;
}
/** The cases of payments taken back of which something is missing. */
const missing = (world: PaymentWorld) =>
  world.sql<{ id: string; payment: string }[]>`
    SELECT c.id, c.payment_id AS payment FROM app.support_case c JOIN app.payment p ON p.id = c.payment_id
    JOIN app.debit d ON d.id = p.debit_id
    WHERE c.kind = 'money_recovery' AND c.debt_id IS NULL AND c.state <> 'resolved' ORDER BY d.provider_reference`;
/** Who bears one of them: two people decide what one proposed before, or one proposes it, decided at once or later. */
async function bearOne(world: PaymentWorld, draw: Draw, { admin, finance }: Two): Promise<void> {
  const cases = await missing(world);
  if (cases.length === 0) return;
  const { id } = draw.one(cases);
  const decideIt = async (): Promise<boolean> => {
    const [its] = (await moneyOf(world, finance, id))["corrections"] as Json[];
    if (its?.["can_approve"] !== true) return false;
    const decision = await decideAsSaid(world, draw, finance, its);
    meet(`borne: ${decision === "refuse" ? "refused" : String(its["kind"])}`);
    // It ends with what's left, and not before.
    const { left_xof: left } = its["effect"] as { left_xof: number };
    const ended = !(await missing(world)).some((each) => each.id === id);
    expect(ended).toBe(decision === "approve" && left === 0);
    return true;
  };
  if (draw.chance(0.7) && (await decideIt())) return;
  const kinds = Object.keys(await offeredOn(world, admin, id)) as Bears[];
  if (kinds.length === 0) return;
  await proposedOn(world, admin, id, draw.one(kinds));
  if (draw.chance(0.6)) await decideIt();
}
/** In the end each of them can be settled, or says what comes first: the partner's word, or a difference with it. */
async function borneOrWaits(world: PaymentWorld, who: string): Promise<void> {
  for (const { id, payment } of await missing(world)) {
    const money = await moneyOf(world, who, id);
    const [{ differs }] = await world.sql<[{ differs: boolean }]>`
      SELECT EXISTS (SELECT 1 FROM app.difference WHERE payment_id = ${payment} AND settled_at IS NULL) AS differs`;
    const waits = (money["corrections"] as Json[]).some(({ state }) => state === "proposed");
    const offers = (money["correction_options"] as Json[]).length > 0;
    expect({ id, now: offers || waits || differs || money["options_wait_for"] !== undefined }).toEqual({
      id,
      now: true,
    });
  }
}
/** One of those that a difference offers: of the first that a correction may settle, from one drawn on. */
async function proposeOne(world: PaymentWorld, draw: Draw, { admin }: Two): Promise<boolean> {
  const open = await listed(world, admin, "open");
  if (open.length === 0) return false;
  const from = open.indexOf(draw.one(open));
  // Half of the time, one whose only way out for now is that our side stands is left for later: another may come.
  const enough = draw.chance(0.5) ? (each: string) => each !== "keep_ours" : () => true;
  let [id, read, kinds] = ["", {} as Json, [] as string[]];
  for (id of [...open.slice(from), ...open.slice(0, from)]) {
    read = await readDifference(world, admin, id);
    kinds = Object.keys(offered(read));
    if (kinds.some(enough)) break;
  }
  if (!kinds.some(enough)) return false;
  // Our side is nearly always offered: the others come first when they are.
  const others = kinds.filter((each) => each !== "keep_ours");
  const kind = draw.one(others.length > 0 && draw.chance(0.7) ? others : kinds);
  if (offered(read)[kind]?.["needs_proof"] === true) read = await attachAnswer(world, admin, id);
  // The partner may have said something meanwhile.
  if (offered(read)[kind] === undefined) return false;
  await proposed(world, admin, id, kind);
  return true;
}
/**
 * Today's statement will put right something an earlier one had wrong: what a line lacked, under the same reference; or
 * it brings back some of the money that nothing here explained, all of it, or more than left.
 */
async function putRight(world: PaymentWorld, draw: Draw, more: More[]): Promise<void> {
  const rows = await world.sql<Omit<StatementLine, "currency" | "effectiveAt">[]>`
    SELECT m.kind, CASE m.kind WHEN 'collection' THEN 'in' ELSE 'out' END AS direction, m.reference, m.merchant,
           m.provider_reference AS "providerReference", (m.amount_xof - coalesce(x.amount_xof, 0))::int AS amount
    FROM app.simulated_misstatement x JOIN app.simulated_movement m USING (provider_reference)
    JOIN app.partner_statement s ON s.day = m.settles_at::date
    WHERE m.kind = x.line AND m.amount_xof > coalesce(x.amount_xof, 0)
    UNION ALL
    SELECT l.kind, 'in', l.reference, l.merchant, l.provider_reference, l.amount_xof::int
    FROM app.statement_line l WHERE l.kind = 'withdrawal' AND l.direction = 'out'
    ORDER BY 5`;
  const left = rows.filter((row) => !more.some(({ line }) => line.providerReference === row.providerReference));
  if (left.length === 0) return;
  const its = draw.one(left);
  const back = its.kind === "withdrawal";
  const amount = its.amount * (back ? draw.one([0.5, 1, 1.5]) : 1);
  const line = { ...its, amount, currency: "XOF", effectiveAt: world.now().epochMicroseconds } as const;
  more.push({ day: today(world), line });
  meet(back ? "brought back" : "put right");
}
/**
 * Mon Bro puts money at the partner itself, which today's statement will say, and nothing of ours; or the partner takes some
 * of it out again, under the same reference, as a transfer that didn't go through.
 */
function putIn(world: PaymentWorld, draw: Draw, more: More[]): void {
  const there = more.filter(
    ({ line: { providerReference: its } }) =>
      its.startsWith("SIM-OWN") && more.filter(({ line }) => line.providerReference === its).length === 1,
  );
  const back = there.length > 0 && draw.chance(0.4) ? draw.one(there).line : undefined;
  const line: StatementLine = {
    ...{ kind: "withdrawal", direction: back === undefined ? "in" : "out", currency: "XOF", reference: null },
    ...{ merchant: null, providerReference: back?.providerReference ?? `SIM-${randomId("OWN")}` },
    amount: back === undefined ? 5_000 * (1 + draw.upTo(3)) : back.amount * draw.one([0.2, 1]),
    effectiveAt: world.now().epochMicroseconds,
  };
  more.push({ day: today(world), line });
  meet(back === undefined ? "Mon Bro's put in" : "Mon Bro's taken out");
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
  const other = draw.chance(0.5) ? null : draw.chance(0.5) ? xof - 500 : xof + 500;
  await world.plays.misstate(ref, line, other);
  meet(other === null ? "left out" : "misstated");
}
