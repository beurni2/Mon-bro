// The partner's word about one refund or payout of ours, told in any order, while two people correct what differs (F12,
// F13; T34, T38 to T43; FQ127; docs/plans/stage-4-corrections.md section 3). It says of three movements, ours, the same
// again and another sum, that each left, didn't, came back or is on its way, in messages, in its record, or in the
// statement of a day; and two people settle what's open, as it may be then, at any moment.
//
// An approval always leaves fewer differences open, and money of ours said to have come back is never taken as gone. In
// the end, once its record and its last words say what its statements have, what they have more or less than our books is
// what's still open, to the franc, in the half of the runs whose people settle fees and losses alone until then; and our
// side kept of each settles it, and leaves nothing of it in doubt.
//
// Each run is drawn from its number, so one that fails is played again by it: `CORRECTION_RUNS=17-17`.
import { ensurePayouts, PartnerUnreachable, type Movement } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { people } from "./asks.ts";
import { correct, kinds, lineFor, never, readDifference, refunded, two } from "./correction-world.ts";
import { drawn, type Draw } from "./drawn.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, trialOn, type PaymentWorld } from "./payment-world.ts";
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
import { amend, differencesOf, nextDay, today } from "./statement-world.ts";

const [FROM = 1, TO = 8] = (process.env["CORRECTION_RUNS"] ?? "1-16").split("-").map(Number);
const DAYS = 5;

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

/** A refund or a payout the partner told of, and that our books have. */
interface Sent {
  readonly first: Movement;
  say(over: Partial<Movement>): Movement;
  /** What its record answers from now on. */
  record(movements: Movement[]): void;
  /** Has it asked. */
  ask(): Promise<unknown>;
  /** What's in doubt of it. */
  trouble(): Promise<string | null>;
}
async function ourRefund(world: PaymentWorld): Promise<Sent> {
  const { refund, payment, say, first } = await refunded(world);
  return {
    ...{ first, say },
    record: (movements) => {
      world.recordRefund(...movements);
    },
    ask: () => world.hint(refund, "refund"),
    trouble: async () => (await world.refunds(payment.debit ?? ""))[0]?.trouble ?? null,
  };
}
async function ourPayout(world: PaymentWorld, sender: string): Promise<Sent> {
  await ensurePayouts(world);
  const shop = await paidShop(world);
  await sold(world, shop);
  await world.pass(HELD_FOR + DAY / 2);
  await prepare(world);
  world.script.payout = new PartnerUnreachable("nothing yet");
  await sendNow(world, sender, [(await onlyPayout(world, shop)).id]);
  await world.work();
  const payout = await onlyPayout(world, shop);
  const say = (over: Partial<Movement> = {}) => payoutMovement(world, payout, shop.merchant, over);
  const first = say();
  recordPayout(world, first);
  await world.tell(first);
  await world.pass(10 * MINUTE);
  const trouble = async () => (await onlyPayout(world, shop)).trouble;
  expect(await trouble()).toBeNull();
  return {
    ...{ first, say, trouble },
    record: (movements) => {
      recordPayout(world, ...movements);
    },
    ask: () => world.hint(payout, "payout"),
  };
}

const openOnes = async (world: PaymentWorld) => (await differencesOf(world)).filter(({ settled }) => !settled);
/** What our books say left the partner since `before`, by all but the payments. */
async function leftOurBooks({ sql: db }: PaymentWorld): Promise<number> {
  const [row] = await db<[{ xof: number }]>`
    SELECT coalesce(-sum(m.change_xof), 0)::float8 AS xof FROM app.account_move m JOIN app.journal_entry j ON j.id = m.entry_id
    WHERE j.kind <> 'payment_confirmed'`;
  return row.xof;
}

/** Whether a difference says that the partner has `theirs` of our `movement`: open, or settled by two people as it is. */
async function about({ sql: db }: PaymentWorld, { providerReference }: Movement, theirs: number): Promise<boolean> {
  const rows = await db`
    SELECT 1 FROM app.difference WHERE provider_reference = ${providerReference}
      AND coalesce(partner_xof * partner_times, 0) = ${theirs} AND settled_by IS DISTINCT FROM 'partner'`;
  return rows.length > 0;
}

describe("a refund or a payout, whatever the partner says of it and when", () => {
  for (let run = FROM; run <= TO; run += 1)
    it(
      `run ${String(run)}`,
      trialOn(sql)(
        (world) => play(world, drawn(run * 6_151), { payout: run % 2 === 0, keeps: run % 4 < 2 }),
        undefined,
        false,
      ),
      60_000,
    );
});

/** Of a payout, or of a refund; and whether our side is kept meanwhile, or only a fee and a loss are settled. */
interface Drawn {
  readonly payout: boolean;
  readonly keeps: boolean;
}
async function play(world: PaymentWorld, draw: Draw, { payout, keeps }: Drawn): Promise<void> {
  const who = await two(world);
  const before = await leftOurBooks(world);
  const sent = payout ? await ourPayout(world, who.approver) : await ourRefund(world);
  const now = () => world.now().epochMicroseconds;
  const { first } = sent;
  const others = [
    { providerReference: "SIM-AGAIN", amount: first.amount },
    { providerReference: "SIM-PLUS", amount: 700 },
  ];
  /** What it last said of each; nothing yet of the two others. */
  const last: (Movement | undefined)[] = [first];
  const says = (of: number, status: Movement["status"], sum?: number): Movement => {
    const its = {
      ...(of === 0 ? first : sent.say({ effectiveAt: last[of]?.effectiveAt ?? now(), ...others[of - 1] })),
      ...(sum !== undefined && { amount: sum }),
    };
    if (status === "confirmed") return its;
    if (status === "reversed") return { ...its, status, code: "TAKEN_BACK", reversedAt: now() };
    return { ...its, status, ...(status !== "pending" && { code: "NOT_DONE" }), effectiveAt: null };
  };
  /** What it last said for certain of ours: in progress may be an older word come late. */
  let certain: Movement = first;
  /** Whether its record says what it last said, too. */
  let recorded = true;
  const books = () => {
    recorded = true;
    return last.filter((its) => its !== undefined);
  };
  /** The movements its statements have, each once, in one part or two. */
  const lines = new Map<number, readonly number[]>();
  const has = (of: number) => (lines.get(of) ?? []).reduce((sum, amount) => sum + amount, 0);
  const story: string[] = [];

  for (let day = 0; day < DAYS; day += 1) {
    // What the statement of the day before shows, and what's open since, is settled in the morning or later.
    for (let turn = 0; turn < 3; turn += 1) if (draw.chance(0.5)) story.push(await settle(world, draw, who, keeps));
    for (let step = 0; step < 3; step += 1) {
      const what = draw.one(["word", "word", "word", "word", "record", "line", "line", "correct"] as const);
      const of = draw.one([0, 0, 1, 1, 2]);
      if (what === "word") {
        const its = draw.chance(0.15)
          ? says(of, "confirmed", 500 * (1 + draw.upTo(9)))
          : says(of, draw.one(["confirmed", "confirmed", "failed", "reversed", "pending", "unknown"]));
        last[of] = its;
        if (of === 0 && its.status !== "pending" && its.status !== "unknown") certain = its;
        recorded = false;
        if (draw.chance(0.8)) sent.record(books());
        await world.tell(its);
        story.push(`${String(of)} ${its.status} ${String(its.amount)}`);
      } else if (what === "record") {
        sent.record(books());
        await sent.ask();
        story.push("asked");
      } else if (what === "line" && !lines.has(of)) {
        // Whole, or in two parts; and ours in its first part alone, now and then.
        const whole = lineFor({ ...says(of, "confirmed"), effectiveAt: now() });
        const part = draw.one([whole.amount, whole.amount, whole.amount / 2, 500]);
        const parts = [part, ...(part === whole.amount || (of === 0 && draw.chance(0.5)) ? [] : [whole.amount - part])];
        lines.set(of, parts);
        amend(world, today(world), (its) => [...its, ...parts.map((amount) => ({ ...whole, amount }))]);
        story.push(`${String(of)} stated ${parts.join(" + ")}`);
      } else if (what === "correct") story.push(await settle(world, draw, who, keeps));
      await world.pass((10 + draw.upTo(200)) * MINUTE);
    }
    await nextDay(world);
    story.push("next day");
    // Our own, once the statement of its day is here, is on one, whole, or a difference says so, open or settled.
    if (has(0) !== first.amount) {
      const said = certain.status === "confirmed" ? certain.amount : 0;
      const theirs = has(0) > 0 ? has(0) : said === first.amount ? 0 : said;
      // What its message says may not be what its record does.
      if (recorded || has(0) > 0) expect(await about(world, first, theirs), story.join("; ")).toBe(true);
    }
    // What's to verify has something open, once it says what its statements have.
    const agrees = last.every(
      (its, of) => its === undefined || (its.status === "confirmed" && (!lines.has(of) || its.amount === has(of))),
    );
    if (recorded && agrees && (await sent.trouble()) !== null)
      expect(await openOnes(world), story.join("; ")).not.toEqual([]);
    // Its money came back, says the partner, its record too: whatever was settled before, somebody is to look.
    if (recorded && last[0]?.status === "reversed") expect(await sent.trouble(), story.join("; ")).not.toBeNull();
  }

  // In the end, all it says is what its statements have.
  for (const of of [0, 1, 2])
    if (last[of] !== undefined || lines.has(of))
      last[of] = lines.has(of) ? says(of, "confirmed", has(of)) : says(of, "failed");
  const all = books();
  sent.record(all);
  for (const its of all) await world.tell(its);
  await world.pass(HOUR);
  await nextDay(world);
  await nextDay(world);

  const left = await openOnes(world);
  const theirs = [0, 1, 2].reduce((sum, of) => sum + has(of), 0);
  const between = left.reduce((sum, its) => sum + (its.theirs ?? 0) * (its.times ?? 0) - (its.ours ?? 0), 0);
  // What was kept of our side still differs, and nobody is to look at it again (./statement-random.test.ts counts it).
  if (!keeps) expect(theirs - ((await leftOurBooks(world)) - before), story.join("; ")).toBe(between);
  expect((await sent.trouble()) !== null).toBe(left.length > 0);
  for (let more = left.length; more > 0; more -= 1) {
    const [its = never()] = await openOnes(world);
    await correct(world, who, its.id, "keep_ours");
  }
  for (const later of [HOUR, DAY]) {
    await sent.ask();
    await world.pass(later);
    expect(await openOnes(world)).toEqual([]);
    expect(await sent.trouble()).toBeNull();
  }
}

/** Two people settle one of what's open, in one of the ways it offers. */
async function settle(
  world: PaymentWorld,
  draw: Draw,
  who: Awaited<ReturnType<typeof two>>,
  keeps: boolean,
): Promise<string> {
  const before = await openOnes(world);
  if (before.length === 0) return "nothing open";
  const { id } = draw.one(before);
  const ways = kinds(await readDifference(world, who.author, id)).filter((way) => keeps || way !== "keep_ours");
  if (ways.length === 0) return "nothing to do yet";
  const way = draw.one(ways);
  await correct(world, who, id, way);
  expect((await openOnes(world)).length, way).toBeLessThan(before.length);
  return `${way}, ${String(before.length)} open`;
}
