// The partner's statements, and what they show that our own books don't (spec §16; F13; T34, T40, T42, T55, T56; ADR-077;
// docs/plans/stage-4-reconciliation.md sections 2 to 5). After each test our books add up, and unless a test speaks for
// the partner, they're the simulated partner's too (./payment-world.ts, ./orders.ts). ./statement-reads.test.ts has what
// Studio reads and does.
import {
  addPayoutStep,
  daysToAsk,
  ensureStatements,
  fakeClock,
  PartnerUnreachable,
  PartnerUnreadable,
  saleMoney,
  shareOf,
  statementOf,
  type Movement,
  type Statement,
  type StatementLine,
} from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { appSql } from "../database.ts";
import { operator } from "../support/money-cases.ts";
import { debtOf, owing } from "../support/paid-cases.ts";
import { people, refusal, someone } from "./asks.ts";
import { readDifference } from "./correction-world.ts";
import { entriesOf, removeOrders } from "./orders.ts";
import { acts, asked, DAY, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutsOf,
  payoutSteps,
  prepare,
  preview,
  send,
  sendNow,
  sold,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import {
  amend,
  compared,
  differencesOf,
  differenceSteps,
  holdBack,
  lookIsDue,
  lookNow,
  nextDay,
  onlyDifference,
  today,
  turn,
} from "./statement-world.ts";

const sql = appSql(10);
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

const trial = trialOn(sql);
/** The partner says only what the test does. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);

const daysKept = async (world: PaymentWorld): Promise<string[]> =>
  (await world.sql<{ day: string }[]>`SELECT day::text AS day FROM app.partner_statement ORDER BY day`).map(
    ({ day }) => day,
  );
const comparedDays = async (world: PaymentWorld): Promise<string[]> =>
  (
    await world.sql<{ day: string }[]>`
      SELECT day::text AS day FROM app.partner_statement WHERE compared_at IS NOT NULL ORDER BY day`
  ).map(({ day }) => day);
const lineOf = (lines: readonly StatementLine[], kind: StatementLine["kind"]): StatementLine => {
  const [first, ...others] = lines.filter((line) => line.kind === kind);
  if (first === undefined || others.length > 0) throw new Error(`${String(others.length + 1)} lines, or none`);
  return first;
};

describe("a day of the partner's account (spec §16; T40, T42)", () => {
  it(
    "is asked for once it's over, kept once, and agrees with ours to the franc",
    trial(async (world) => {
      const first = today(world);
      await ensureStatements(world);
      const one = await paid(world);
      const other = await paid(world);
      await other.end("buyer_cancelled");
      await world.pass(HOUR);
      expect(world.askedDays).toEqual([]);
      await nextDay(world);
      expect(await daysKept(world)).toEqual([first]);
      // Two payments, and one given back.
      expect(await compared(world, first)).toEqual({ lines: 3, same: 3, theirs: 15_000, ours: 15_000, compared: true });
      await one.price(12_000);
      await nextDay(world);
      await nextDay(world);
      expect(await daysKept(world)).toEqual([first, today(world, -2), today(world, -1)]);
      expect(await compared(world, today(world, -2))).toMatchObject({
        lines: 1,
        same: 1,
        theirs: 12_000,
        ours: 12_000,
      });
      expect(await compared(world, today(world, -1))).toMatchObject({
        lines: 0,
        same: 0,
        theirs: 12_000,
        ours: 12_000,
      });
      expect(await differencesOf(world)).toEqual([]);
      // Each one that came was asked for once.
      expect([...new Set(world.askedDays)]).toHaveLength(world.askedDays.length);
    }),
  );
  it(
    "that has a payout, what a shop gave back and a payment taken back agrees too",
    trial(async (world) => {
      await ensureStatements(world);
      const { repay } = await owing(world);
      await repay(15_000);
      await world.pass(HOUR);
      const lost = await paid(world);
      await world.plays.takeBack(lost.payment.theirs ?? "");
      await nextDay(world);
      const rows = await world.sql<{ day: string; ours: number; theirs: number; same: boolean }[]>`
        SELECT s.day::text AS day, d.closing_xof::int AS ours, s.closing_xof::int AS theirs, s.same_lines = s.lines AS same
        FROM app.partner_statement s JOIN app.account_day d USING (provider, environment, day) ORDER BY s.day`;
      expect(rows.length).toBeGreaterThan(2);
      for (const { ours, theirs, same } of rows) expect({ ours, same }).toEqual({ ours: theirs, same: true });
      expect(await world.sql`SELECT DISTINCT kind FROM app.statement_line ORDER BY kind`).toMatchObject(
        ["collection", "payout", "refund", "repayment", "reversal"].map((kind) => ({ kind })),
      );
      expect(await differencesOf(world)).toEqual([]);
    }),
  );
  it(
    "is asked for again each hour while the partner doesn't have it, can't be reached, or says what can't be read",
    trial(async (world) => {
      const [first, second] = [today(world), today(world, 1)];
      await paid(world);
      const said = new Map<string, null | Error>([[first, null]]);
      world.script.statement = (its, day) => {
        const instead = said.get(day);
        if (instead instanceof Error) throw instead;
        return instead === null ? null : its;
      };
      await nextDay(world);
      expect(await daysKept(world)).toEqual([]);
      said.set(first, new PartnerUnreadable("a statement", "{}"));
      await nextDay(world);
      // One that can't be read keeps no other from coming, and is still missing.
      expect(await daysKept(world)).toEqual([second]);
      expect(await compared(world, second)).toMatchObject({ lines: 0, theirs: 15_000, ours: 15_000, compared: true });
      said.set(first, new PartnerUnreachable("a statement"));
      const asked = world.askedDays.length;
      await world.pass(3 * HOUR);
      expect(world.askedDays.slice(asked)).toEqual([first, first, first]);
      expect(await world.late()).toEqual(["statements 1"]);
      said.clear();
      await world.pass(HOUR);
      expect(await daysKept(world)).toEqual([first, second]);
      expect(await world.late()).toEqual([]);
      expect(await compared(world, first)).toEqual({ lines: 1, same: 1, theirs: 15_000, ours: 15_000, compared: true });
      expect(await differencesOf(world)).toEqual([]);
    }),
  );
  it(
    "that doesn't add up isn't one: nothing of it is kept",
    trial(async (world) => {
      const first = today(world);
      await paid(world);
      // As every adapter answers it, through `statementOf`.
      world.script.statement = (its) => (its === null ? null : statementOf({ ...its, closing: its.closing + 1 }));
      await nextDay(world);
      expect(await daysKept(world)).toEqual([]);
      expect(world.askedDays).toContain(first);
      expect(await world.sql`SELECT 1 FROM app.account_day`).toHaveLength(0);
    }),
  );
  it("nor is one with a line of another day, that goes the wrong way, or that our tables couldn't keep", () => {
    const line: StatementLine = {
      ...{ kind: "collection", direction: "in", amount: 100, currency: "XOF", merchant: null, reference: null },
      ...{ providerReference: "SIM-PAY-1", effectiveAt: BigInt(Date.parse("2027-01-04T10:00:00Z")) * 1000n },
    };
    const its = (over: Partial<StatementLine>): Statement => {
      const { direction, amount } = { ...line, ...over };
      const closing = direction === "in" ? amount : -amount;
      return { day: "2027-01-04", opening: 0, closing, lines: [{ ...line, ...over }], raw: "{}" };
    };
    expect(statementOf(its({})).lines).toEqual([line]);
    for (const over of [
      ...[
        { amount: 0 },
        { amount: 0.5 },
        { amount: 2_000_000_000_000 },
        { currency: "EUR" },
        { direction: "out" as const },
      ],
      ...[{ providerReference: "" }, { providerReference: "two words" }, { providerReference: "x".repeat(129) }],
      ...[{ reference: "one\nline" }, { reference: "" }, { merchant: "x".repeat(129) }],
      ...[{ providerReference: "nul\u0000" }, { reference: "half \ud800" }, { providerReference: "half\udc00" }],
      { effectiveAt: line.effectiveAt + 86_400_000_000n },
    ])
      expect(() => statementOf(its(over)), Object.keys(over).join()).toThrow(PartnerUnreadable);
  });
  it("nor is one whose balances are so far apart that what a night changed them by couldn't be kept", () => {
    const most = 500_000_000_000;
    const moving = (opening: number, change: number): Statement => {
      const line: StatementLine = {
        ...{ kind: "withdrawal", direction: change > 0 ? "in" : "out", amount: Math.abs(change), currency: "XOF" },
        ...{ merchant: null, reference: null, providerReference: "SIM-OTH-1" },
        effectiveAt: BigInt(Date.parse("2027-01-04T10:00:00Z")) * 1000n,
      };
      return { day: "2027-01-04", opening, closing: opening + change, lines: [line], raw: "{}" };
    };
    for (const [opening, change] of [
      [most, -1],
      [-most, 1],
      [most - 1, 1],
      [1 - most, -1],
    ] as const)
      expect(statementOf(moving(opening, change)).opening).toBe(opening);
    for (const [opening, change] of [
      [most, 1],
      [-most, -1],
      [most + 1, -1],
      [-most - 1, 1],
    ] as const)
      expect(() => statementOf(moving(opening, change)), String(opening)).toThrow(PartnerUnreadable);
  });
  it(
    "that fails keeps no other from coming, and is tried again",
    trial(async (world) => {
      const [first, second] = [today(world), today(world, 1)];
      await paid(world);
      world.script.statement = () => null;
      await nextDay(world);
      await nextDay(world);
      world.script.statement = (its, day) => {
        if (day === first) throw new Error("a fault of the adapter's");
        return its;
      };
      await lookIsDue(world);
      await turn(world);
      expect(await daysKept(world)).toEqual([second]);
      expect(await world.sql`SELECT state, attempts FROM app.job WHERE kind = 'statements.fetch'`).toEqual([
        { state: "queued", attempts: 1 },
      ]);
      world.script.statement = null;
      await world.pass(HOUR);
      expect(await daysKept(world)).toEqual([first, second]);
      for (const day of [first, second])
        expect(await compared(world, day)).toMatchObject({ theirs: 15_000, ours: 15_000, compared: true });
    }),
  );
  it(
    "that can't be read, nor kept aside, keeps no other from coming either, and is tried again",
    trial(async (world) => {
      const [first, second] = [today(world), today(world, 1)];
      await paid(world);
      world.script.statement = () => null;
      await nextDay(world);
      await nextDay(world);
      let broken: string | undefined;
      world.script.statement = (its, day) => {
        broken ??= day;
        // A reason that our table doesn't know, for the day that's asked first.
        if (day === broken) throw new PartnerUnreadable("a statement", "{}", "unheard_of" as "text");
        return its;
      };
      await lookIsDue(world);
      await turn(world);
      expect(await daysKept(world)).toEqual([first, second].filter((day) => day !== broken));
      expect(await world.sql`SELECT day FROM app.unread_statement`).toEqual([]);
      expect(await world.sql`SELECT state, attempts FROM app.job WHERE kind = 'statements.fetch'`).toEqual([
        { state: "queued", attempts: 1 },
      ]);
    }),
  );
  it(
    "that never answers keeps no other from coming, though a look ends after three without an answer",
    trial(async (world) => {
      const days = Array.from({ length: 5 }, (_, day) => today(world, day));
      const last = days[4] ?? "";
      await paid(world);
      world.script.statement = () => null;
      for (let night = 0; night < days.length; night += 1) await nextDay(world);
      world.script.statement = (its, day) => {
        if (day === last) return its;
        throw new PartnerUnreachable("a statement of an old day");
      };
      const asked = world.askedDays.length;
      await world.pass(HOUR);
      expect(world.askedDays.slice(asked).filter((day) => day !== last)).toHaveLength(3);
      await world.pass(4 * HOUR);
      expect(await daysKept(world)).toEqual([last]);
      world.script.statement = null;
      await world.pass(HOUR);
      expect(await daysKept(world)).toEqual(days);
      expect(await differencesOf(world)).toEqual([]);
    }),
  );
  it(
    "isn't compared while the look goes on: an earlier day may still come, and its lines count first",
    trial(async (world) => {
      const [first, second] = [today(world), today(world, 1)];
      await paid(world);
      world.script.statement = () => null;
      await nextDay(world);
      await nextDay(world);
      // At an odd hour, a look over two days starts from the later one (`daysToAsk`). While it asks for the earlier one,
      // another turn of the worker goes by.
      if ((world.now().epochMicroseconds / BigInt(HOUR * 1000)) % 2n === 0n) world.clock.advance(HOUR);
      const looked: string[] = [];
      const seen: string[] = [];
      world.script.statement = async (its, day) => {
        looked.push(day);
        if (day === first) {
          expect(await daysKept(world)).toEqual([second]);
          await turn(world);
          seen.push(...(await comparedDays(world)));
        }
        return its;
      };
      await lookIsDue(world);
      await turn(world);
      expect(looked).toEqual([second, first]);
      expect(seen).toEqual([]);
      world.script.statement = null;
      await world.pass(MINUTE);
      for (const day of [first, second])
        expect(await compared(world, day)).toMatchObject({ theirs: 15_000, ours: 15_000, compared: true });
    }),
  );
  it(
    "ends its look before its lease does, and goes on at once with those left",
    trial(async (world) => {
      await paid(world);
      world.script.statement = () => null;
      for (let night = 0; night < 5; night += 1) await nextDay(world);
      // Each answer takes 100 seconds of the worker's own time.
      let took = 0;
      const own = performance.now.bind(performance);
      const time = vi.spyOn(performance, "now").mockImplementation(() => own() + took);
      try {
        world.script.statement = (its) => {
          took += 100_000;
          return its;
        };
        await lookIsDue(world);
        await turn(world);
        expect(await daysKept(world)).toHaveLength(3);
        await world.work();
        expect(await daysKept(world)).toHaveLength(5);
      } finally {
        time.mockRestore();
      }
    }),
  );
  it("among many that miss, is one of the last, or one of the others when its hour comes", () => {
    const missing = Array.from({ length: 366 }, (_, day) => `day ${String(day)}`);
    const at = (hour: number) => fakeClock(new Date(hour * HOUR).toISOString()).peek();
    const oldestFirst = missing.slice(0, 40).reverse();
    expect(daysToAsk([], at(7))).toEqual([]);
    // The one a look starts from changes too.
    expect(daysToAsk(missing.slice(0, 40), at(40))).toEqual(oldestFirst);
    expect(daysToAsk(missing.slice(0, 40), at(47))).toEqual([...oldestFirst.slice(7), ...oldestFirst.slice(0, 7)]);
    const seen = new Set<string>();
    for (let hour = 100; hour < 111; hour += 1) {
      const asked = daysToAsk(missing, at(hour));
      expect(asked.length).toBeLessThanOrEqual(62);
      expect(asked).toEqual(expect.arrayContaining(missing.slice(0, 31)));
      for (const day of asked) seen.add(day);
    }
    expect(seen.size).toBe(366);
  });
  it(
    "is closed on our side from the first the partner is asked for, though nothing moved on it",
    trial(async (world) => {
      const first = today(world);
      await asked(world);
      world.script.answer = null;
      const comes = holdBack(world, first);
      await nextDay(world);
      await paid(world);
      await nextDay(world);
      expect(await compared(world, today(world, -1))).toMatchObject({ theirs: 15_000, ours: 15_000 });
      comes();
      await lookNow(world);
      expect(await compared(world, first)).toEqual({ lines: 0, same: 0, theirs: 0, ours: 0, compared: true });
      expect(await differencesOf(world)).toEqual([]);
    }),
  );
  it(
    "that lost its comparison gets it back, and the days after it wait for it",
    trial(async (world) => {
      await paid(world);
      const comes = holdBack(world, today(world));
      await nextDay(world);
      comes();
      await lookIsDue(world);
      await turn(world);
      await world.sql`UPDATE app.job SET state = 'dead', lease_until = NULL WHERE kind = 'statement.compare'`;
      const first = today(world, -1);
      await world.pass(DAY);
      const second = today(world, -1);
      expect(await compared(world, first)).toMatchObject({ compared: false });
      expect(await compared(world, second)).toMatchObject({ compared: false });
      await ensureStatements(world);
      await world.work();
      expect(await compared(world, first)).toMatchObject({ same: 1, compared: true });
      expect(await compared(world, second)).toMatchObject({ theirs: 15_000, ours: 15_000, compared: true });
    }),
  );
  it(
    "once closed never changes: what we hear of it later counts on the next one",
    scripted(async (world) => {
      const first = today(world);
      const sale = await paid(world);
      world.holdRefunds();
      await sale.end("buyer_cancelled");
      await world.pass(MINUTE);
      const [refund] = await world.refunds(sale.payment.debit ?? "");
      if (refund === undefined) throw new Error("no refund");
      const merchant = await world.merchantOf(sale.order);
      const moved = world.refundMovement(refund, merchant);
      await nextDay(world);
      expect(await compared(world, first)).toMatchObject({ theirs: 15_000, ours: 15_000 });
      // It says today that it gave the money back the day before.
      await world.tell(moved);
      await world.work();
      expect((await world.refunds(sale.payment.debit ?? ""))[0]).toMatchObject({ state: "confirmed" });
      expect(await compared(world, first)).toMatchObject({ theirs: 15_000, ours: 15_000 });
      await nextDay(world);
      expect(await compared(world, first)).toMatchObject({ theirs: 15_000, ours: 15_000 });
      expect(await compared(world, today(world, -1))).toMatchObject({ theirs: 15_000, ours: 0 });
      // The statement of the day it says it moved doesn't have it.
      expect(await onlyDifference(world)).toMatchObject({
        movement: "refund",
        kind: "ours_only",
        ours: 15_000,
        recorded: true,
        theirs: null,
      });
    }),
  );
});

describe("what a statement alone tells is the partner's word (T34, T42, T55)", () => {
  /** Nothing of what it does arrives, and it answers nothing, from `quiet` on. */
  const quietening = () => {
    const hears = { messages: true, answers: true };
    const quiet = () => {
      hears.messages = false;
      hears.answers = false;
    };
    return { hears, quiet };
  };
  const heardOf = async (world: PaymentWorld): Promise<string[]> =>
    (
      await world.sql<{ line: string }[]>`
        SELECT concat_ws(' ', l.kind, m.outcome) AS line FROM app.partner_message m
        JOIN app.statement_line l ON l.statement_id = m.statement_id AND l.position = m.statement_position
        ORDER BY m.received_at, l.position`
    ).map(({ line }) => line);

  const paying = quietening();
  it(
    "a payment, then its shop's payout and another's refund: each is confirmed by it, once",
    trial(async (world) => {
      paying.quiet();
      await ensureStatements(world);
      const shop = await paidShop(world);
      const orders = [];
      for (const branchId of [shop.branch, shop.branch])
        orders.push(await world.order({ branchId, variantId: shop.variant }));
      for (const order of orders) await world.start(order);
      await world.pass(MINUTE);
      const [kept = "", ended = ""] = orders;
      expect(await world.payment(kept)).toMatchObject({ state: "pending", taken: null });
      await nextDay(world);
      const [payment, other] = [await world.payment(kept), await world.payment(ended)];
      for (const one of [payment, other]) {
        expect(one).toMatchObject({ state: "confirmed", pays: true, taken: 15_000 });
        expect((await world.steps(one.id)).slice(-2)).toEqual(["heard confirmed", "confirmed"]);
      }
      await acts(world, kept).price(15_000);
      await acts(world, kept).handOver();
      await acts(world, ended).end("buyer_cancelled");
      await world.pass(HELD_FOR + DAY / 2);
      const [refund] = await world.refunds(other.debit ?? "");
      expect(refund).toMatchObject({ state: "confirmed", amount: 15_000 });
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      await sendNow(world, await operator(world, "admin"), [payout.id]);
      await world.pass(HOUR);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "submitted" });
      await nextDay(world);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", amount: 15_000 });
      expect((await payoutSteps(world, payout.id)).slice(-2)).toEqual(["heard confirmed", "confirmed"]);
      expect(await heardOf(world)).toEqual([
        "collection applied",
        "collection applied",
        "refund applied",
        "payout applied",
      ]);
      expect(await differencesOf(world)).toEqual([]);
    }, paying.hears),
  );
  const losing = quietening();
  it(
    "a payment taken back, and what a shop gave back of what it owes",
    trial(async (world) => {
      await ensureStatements(world);
      const { debt, payment, refund, shop } = await owing(world);
      const other = await paid(world);
      await nextDay(world);
      losing.quiet();
      await world.plays.takeBack(other.payment.theirs ?? "");
      await world.plays.repay(debt.reference, shop.merchant, 15_000);
      await world.pass(HOUR);
      expect(await debtOf(world, payment.debit)).toMatchObject({ back: 0, over: false });
      await nextDay(world);
      expect(await world.payment(other.order)).toMatchObject({ state: "reversed" });
      expect(await debtOf(world, payment.debit)).toMatchObject({ back: 15_000, over: true });
      expect(await heardOf(world)).toEqual(expect.arrayContaining(["reversal applied", "repayment applied"]));
      // What waited for the shop's money leaves by itself.
      expect(await refund()).toMatchObject({ state: "submitted" });
      await nextDay(world);
      expect(await refund()).toMatchObject({ state: "confirmed" });
      expect(await differencesOf(world)).toEqual([]);
    }, losing.hears),
  );
  /** A shop's money the partner says it was given, by the message `over` says, then by its statement. */
  const toldFirst = (
    over: (world: PaymentWorld) => Partial<Movement>,
    body: (world: PaymentWorld, its: ToldFirst) => Promise<void>,
    counted = { back: 0, left: 15_000 },
  ) => {
    const { hears, quiet } = quietening();
    return trialOn(sql)(
      async (world) => {
        await ensureStatements(world);
        const its = await owing(world);
        await nextDay(world);
        quiet();
        const providerReference = await world.plays.repay(its.debt.reference, its.shop.merchant, 15_000);
        const back: Movement = {
          ...world.movement(its.debt, its.shop.merchant),
          ...{ kind: "repayment", providerReference },
        };
        await world.tell({ ...back, ...over(world) });
        await world.pass(HOUR);
        expect(await debtOf(world, its.payment.debit)).toMatchObject(counted);
        await nextDay(world);
        await body(world, { ...its, back });
      },
      hears,
      false,
    );
  };
  type ToldFirst = Awaited<ReturnType<typeof owing>> & { readonly back: Movement };
  it.each<[string, Partial<Movement>]>([
    ["was refused", { status: "failed", code: "REFUSED", effectiveAt: null }],
    ["was of another sum", { amount: 15_500 }],
    ["was another shop's", { merchant: "mer_another" }],
    ["came in a code nobody mapped", { status: "unknown", code: "WHO_KNOWS", effectiveAt: null }],
  ])("what a shop gave back, that a message first said %s: its books say what's true (T34)", (_, over) =>
    toldFirst(
      () => over,
      async (world, { payment, refund, back }) => {
        expect(await debtOf(world, payment.debit)).toMatchObject({ back: 15_000, left: 0, over: true });
        expect(await refund()).toMatchObject({ state: "submitted" });
        expect((await differencesOf(world)).filter(({ settled }) => !settled)).toEqual([]);
        // What it says after its books says otherwise again: the shop owes it, and a person looks.
        await world.tell({ ...back, status: "failed", code: "REFUSED", effectiveAt: null });
        await world.pass(HOUR);
        expect(await debtOf(world, payment.debit)).toMatchObject({ back: 15_000, left: 15_000 });
        expect((await differencesOf(world)).filter(({ settled }) => !settled)).toMatchObject([
          { movement: "shop_return", kind: "ours_only", ours: 15_000, theirs: null },
        ]);
      },
    )(),
  );
  it(
    "what a shop gave back, that a message said it took back: its books may be older, so a person looks",
    toldFirst(
      (world) => ({ status: "reversed", code: "TAKEN_BACK", reversedAt: world.now().epochMicroseconds }),
      async (world, { payment, refund }) => {
        expect(await debtOf(world, payment.debit)).toMatchObject({ back: 0, left: 15_000, over: false });
        expect(await refund()).toMatchObject({ state: "due" });
        const found = await onlyDifference(world);
        expect(found).toMatchObject({
          ...{ movement: "shop_return", kind: "partner_only", ours: null, theirs: 15_000, settled: false },
        });
        // Only the partner can end it.
        expect(await readDifference(world, await someone(world, "finance"), found.id)).toMatchObject({ options: [] });
      },
    ),
  );
  it(
    "what a shop gave back, that a message said was less: what it said counts, and the rest is a difference (F13)",
    toldFirst(
      () => ({ amount: 10_000 }),
      async (world, { payment, refund }) => {
        expect(await debtOf(world, payment.debit)).toMatchObject({ back: 10_000, left: 5_000, over: false });
        expect(await refund()).toMatchObject({ state: "due" });
        expect(await onlyDifference(world)).toMatchObject({
          ...{ movement: "shop_return", kind: "amount", ours: 10_000, theirs: 15_000, settled: false },
        });
      },
      { back: 10_000, left: 5_000 },
    ),
  );
  const unasked = quietening();
  it(
    "a debit Mon Bro never asked for: recorded as what it is, and a difference to examine",
    trial(async (world) => {
      unasked.quiet();
      await world.start(await world.order());
      const its = await world.plays.debitUnasked(null, 9_000);
      await nextDay(world);
      const [payment, ...others] = await world.payments(null);
      expect(others).toEqual([]);
      expect(payment).toMatchObject({ theirs: its, taken: 9_000, trouble: "not_asked" });
      expect(await differencesOf(world)).toMatchObject([
        { movement: "payment", kind: "partner_only", ours: null, theirs: 9_000, times: 1, shown: today(world, -1) },
      ]);
    }, unasked.hears),
  );
});

describe("what a statement shows that we don't have, or that it lacks (spec §16, F13)", () => {
  it(
    "what a shop gave back of its debt, though a message told of it: a later statement that has it settles it",
    trial(async (world) => {
      await ensureStatements(world);
      const { debt, payment, shop } = await owing(world);
      await nextDay(world);
      await world.plays.repay(debt.reference, shop.merchant, 15_000);
      await world.pass(HOUR);
      expect(await debtOf(world, payment.debit)).toMatchObject({ back: 15_000, over: true });
      const day = today(world);
      let left: StatementLine | undefined;
      amend(world, day, (lines) => {
        left = lines.find(({ kind }) => kind === "repayment");
        return lines.filter((line) => line !== left);
      });
      await nextDay(world);
      const found = await onlyDifference(world);
      expect(found).toMatchObject({ movement: "shop_return", kind: "ours_only", settled: false, shown: day });
      expect(found).toMatchObject({ ours: 15_000, recorded: true, theirs: null });
      if (left === undefined) throw new Error("no line of it");
      const line = { ...left, effectiveAt: world.now().epochMicroseconds };
      amend(world, today(world), (lines) => [...lines, line]);
      await nextDay(world);
      expect(await onlyDifference(world)).toMatchObject({ id: found.id, settled: true });
    }),
  );
  it(
    "what a shop gave back that nobody could count, more than it owed: found once it's told, and its statement joins it",
    trialOn(sql)(
      async (world) => {
        await ensureStatements(world);
        const { debt, payment, shop } = await owing(world);
        await nextDay(world);
        await world.plays.repay(debt.reference, shop.merchant, 15_500);
        await world.pass(HOUR);
        expect(await debtOf(world, payment.debit)).toMatchObject({ back: 0, over: false });
        const day = today(world);
        const found = await onlyDifference(world);
        expect(found).toMatchObject({ movement: "shop_return", kind: "partner_only", settled: false, shown: null });
        expect(found).toMatchObject({ ours: null, theirs: 15_500 });
        await nextDay(world);
        expect(await onlyDifference(world)).toEqual({ ...found, shown: day });
      },
      undefined,
      false,
    ),
  );
  it(
    "a payment it leaves out: its record is asked, which doesn't settle it, and a later statement that has it does",
    trial(async (world) => {
      const first = today(world);
      const { order, payment } = await paid(world);
      const its = payment.theirs ?? "";
      await world.plays.misstate(its, "collection", null);
      const calls = world.asked.length;
      await nextDay(world);
      expect(await compared(world, first)).toMatchObject({ lines: 0, same: 0, theirs: 0, ours: 15_000 });
      const found = await onlyDifference(world);
      expect(found).toEqual({
        id: found.id,
        movement: "payment",
        kind: "ours_only",
        ours: 15_000,
        recorded: true,
        theirs: null,
        times: null,
        settled: false,
        shown: first,
        about: payment.id,
      });
      // The partner says that the money moved: its own statement says otherwise.
      expect(new Set(world.asked.slice(calls))).toEqual(new Set([`lookup ${payment.reference}`]));
      expect(await differenceSteps(world, found.id)).toEqual(["found", "asked", "answered 1"]);
      const at = world.now().epochMicroseconds;
      const line: StatementLine = {
        kind: "collection",
        providerReference: its,
        reference: payment.reference,
        merchant: null,
        direction: "in",
        amount: 15_000,
        currency: "XOF",
        effectiveAt: at,
      };
      amend(world, today(world), (lines) => [...lines, line]);
      await nextDay(world);
      expect(await compared(world, today(world, -1))).toMatchObject({
        lines: 1,
        same: 1,
        theirs: 15_000,
        ours: 15_000,
      });
      expect(await onlyDifference(world)).toEqual({ ...found, settled: true });
      expect(await differenceSteps(world, found.id)).toEqual(["found", "asked", "answered 1", "settled"]);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed", taken: 15_000 });
    }),
  );
  it(
    "a payment it has at another sum than its messages and its record say",
    trial(async (world) => {
      const { order, payment } = await paid(world);
      await world.plays.misstate(payment.theirs ?? "", "collection", 14_000);
      await nextDay(world);
      const found = await onlyDifference(world);
      expect(found).toMatchObject({
        movement: "payment",
        kind: "amount",
        ours: 15_000,
        recorded: true,
        theirs: 14_000,
      });
      expect(await differenceSteps(world, found.id)).toEqual(["found", "asked", "answered 1"]);
      expect(await compared(world, today(world, -1))).toMatchObject({
        lines: 1,
        same: 0,
        theirs: 14_000,
        ours: 15_000,
      });
      // The payment is what the partner confirmed of it: a statement's sum corrects nothing by itself.
      expect([await world.payment(order)]).toMatchObject([{ state: "confirmed", taken: 15_000 }]);
    }),
  );
  it(
    "a refund it carried out twice",
    trial(async (world) => {
      const first = today(world);
      const sale = await paid(world);
      await sale.end("buyer_cancelled");
      await world.pass(HOUR);
      const [refund] = await world.refunds(sale.payment.debit ?? "");
      expect(refund).toMatchObject({ state: "confirmed" });
      amend(world, first, (lines) => [...lines, { ...lineOf(lines, "refund"), providerReference: "SIM-REF-AGAIN" }]);
      await nextDay(world);
      const found = await onlyDifference(world);
      expect(found).toMatchObject({
        movement: "refund",
        kind: "twice",
        ours: 15_000,
        recorded: true,
        theirs: 15_000,
        times: 2,
      });
      expect(await compared(world, first)).toMatchObject({ lines: 3, same: 1, theirs: -15_000, ours: 0 });
      expect((await world.refunds(sale.payment.debit ?? ""))[0]).toMatchObject({ state: "confirmed", trouble: null });
      expect(await differenceSteps(world, found.id)).toEqual(["found", "asked", "answered 1"]);
    }),
  );
  it(
    "a payment taken back that no message told of, and that its record doesn't say",
    trial(
      async (world) => {
        const { order } = await paid(world);
        const day = today(world);
        amend(world, day, (lines) => {
          const line = lineOf(lines, "collection");
          return [...lines, { ...line, kind: "reversal", direction: "out" }];
        });
        await nextDay(world);
        // It's the partner's word: ours says so too, and only its record is behind.
        expect([await world.payment(order)]).toMatchObject([{ state: "reversed" }]);
        expect(await compared(world, day)).toMatchObject({ lines: 2, theirs: 0, ours: 0 });
      },
      undefined,
      false,
    ),
  );
  it(
    "the partner's own fees and withdrawals: nothing of ours is asked about them, and no shop's money waits",
    trial(async (world) => {
      await ensureStatements(world);
      const shop = await paidShop(world);
      await sold(world, shop);
      await world.plays.charge(300);
      await world.plays.withdraw(2_000);
      const calls = world.asked.length;
      await nextDay(world);
      expect(await differencesOf(world)).toMatchObject([
        { movement: "fee", kind: "partner_only", ours: null, theirs: 300 },
        { movement: "other", kind: "partner_only", ours: null, theirs: 2_000 },
      ]);
      for (const { id } of await differencesOf(world)) expect(await differenceSteps(world, id)).toEqual(["found"]);
      expect(world.asked).toHaveLength(calls);
      await world.pass(HELD_FOR + DAY / 2);
      await prepare(world);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "preparing" });
      expect(await world.sql`SELECT 1 FROM app.partner_message WHERE statement_id IS NOT NULL`).toHaveLength(0);
    }),
  );
});

describe("a line that isn't what it seems (spec §16, F13)", () => {
  const elsewhere = (lines: readonly StatementLine[], kind: StatementLine["kind"]) =>
    lines.map((line) => (line.kind === kind ? { ...line, merchant: "mer_another_shop" } : line));
  it(
    "a payment and a payout it has for another shop aren't those we recorded",
    trial(async (world) => {
      await ensureStatements(world);
      const shop = await paidShop(world);
      const day = today(world);
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR + DAY / 2);
      await prepare(world);
      amend(world, today(world), (lines) => elsewhere(lines, "payout"));
      await sendNow(world, await operator(world, "admin"), [(await onlyPayout(world, shop)).id]);
      const paidOn = today(world);
      await nextDay(world);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", pays: [sale.order] });
      expect(await onlyDifference(world)).toMatchObject({
        ...{ movement: "payout", kind: "ours_only", ours: 15_000, recorded: true, theirs: null, shown: paidOn },
      });
      expect(await compared(world, paidOn)).toMatchObject({ lines: 1, same: 0, theirs: 0, ours: 0 });
      expect(await compared(world, day)).toMatchObject({ same: 1 });
      const other = await paid(world);
      amend(world, today(world), (lines) => elsewhere(lines, "collection"));
      await nextDay(world);
      expect((await differencesOf(world))[1]).toMatchObject({
        ...{ movement: "payment", kind: "ours_only", ours: 15_000, theirs: null, shown: today(world, -1) },
      });
      expect(await world.payment(other.order)).toMatchObject({ state: "confirmed", taken: 15_000 });
      // Its money may not be there: it doesn't go back, until a later statement has it for our shop, though twice in all.
      await other.end("buyer_cancelled");
      await world.pass(HOUR);
      const back = async () => (await world.refunds(other.payment.debit ?? "")).map(({ state }) => state);
      expect(await back()).toEqual(["due"]);
      const { theirs, reference } = other.payment;
      const line: StatementLine = {
        ...{ kind: "collection", direction: "in", amount: 15_000, currency: "XOF", merchant: null, reference },
        ...{ providerReference: theirs ?? "", effectiveAt: world.now().epochMicroseconds },
      };
      amend(world, today(world), (lines) => [...lines, line]);
      await nextDay(world);
      expect((await differencesOf(world))[1]).toMatchObject({ kind: "twice", times: 2, settled: false });
      await world.pass(HOUR);
      expect(await back()).toEqual(["confirmed"]);
    }),
  );
  it(
    "a debit of another sum it has for another shop is in our books alone",
    trialOn(sql)(
      async (world) => {
        const { order, say } = await asked(world);
        world.record(say({ amount: 14_000 }));
        await world.tell(say({ amount: 14_000 }));
        await world.pass(MINUTE);
        const { theirs, reference } = await world.payment(order);
        expect(await onlyDifference(world)).toMatchObject({ kind: "amount", ours: 15_000, theirs: 14_000 });
        const line: StatementLine = {
          ...{ kind: "collection", direction: "in", amount: 14_000, currency: "XOF", merchant: "mer_another_shop" },
          ...{ providerReference: theirs ?? "", reference, effectiveAt: world.now().epochMicroseconds },
        };
        amend(world, today(world), () => [line]);
        await nextDay(world);
        expect(await onlyDifference(world)).toMatchObject({
          ...{ kind: "ours_only", ours: 14_000, recorded: true, theirs: null },
        });
      },
      undefined,
      false,
    ),
  );
  it(
    "several sums under one reference say no movement of ours: its record does",
    trial(
      async (world) => {
        const order = await world.order();
        await world.start(order);
        amend(world, today(world), (lines) => {
          const its = lineOf(lines, "collection");
          return [
            { ...its, amount: 10_000 },
            { ...its, amount: 5_000 },
          ];
        });
        world.script.answer = new PartnerUnreachable("a test that says nothing yet");
        await nextDay(world);
        expect(await world.payment(order)).toMatchObject({ state: "pending", debit: null });
        const found = await onlyDifference(world);
        expect(found).toMatchObject({ movement: "payment", kind: "partner_only", theirs: 15_000, times: 1 });
        world.script.answer = null;
        await world.pass(6 * HOUR);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", taken: 15_000, pays: true });
        expect(await onlyDifference(world)).toEqual({ ...found, settled: true });
      },
      { messages: false, answers: true },
    ),
  );
  it(
    "that a word names meanwhile for a payout is that payout's, and stays so",
    trialOn(sql)(
      async (world) => {
        await ensureStatements(world);
        const shop = await paidShop(world);
        await sold(world, shop);
        await world.pass(HELD_FOR + DAY / 2);
        await prepare(world);
        world.script.payout = new PartnerUnreachable("a test that says nothing yet");
        const { id } = await onlyPayout(world, shop);
        await sendNow(world, await operator(world, "admin"), [id]);
        const stray: Movement = {
          ...world.movement({ reference: "none" }, "mer_unknown", {
            kind: "payout",
            providerReference: "SIM-OUT-STRAY",
          }),
          reference: null,
        };
        await world.tell(stray);
        await world.work();
        const found = await onlyDifference(world);
        expect(found).toMatchObject({ movement: "payout", kind: "partner_only", theirs: 15_000 });
        await world.tell(stray);
        await inTurn(
          world,
          async (tx) => {
            const [message] = await tx<
              [{ id: string }]
            >`SELECT id FROM app.partner_message ORDER BY received_at, id LIMIT 1`;
            const said = {
              kind: "heard",
              messageId: message.id,
              said: "pending",
              providerReference: "SIM-OUT-STRAY",
            } as const;
            await addPayoutStep(tx, id, { ...said, amountXof: 15_000 }, world.now());
            await tx`UPDATE app.difference SET payout_id = ${id}, version = version + 1 WHERE id = ${found.id}`;
          },
          [() => turn(world)],
        );
        expect(await world.sql`SELECT payout_id, settled_at FROM app.difference`).toEqual([
          { payout_id: id, settled_at: null },
        ]);
      },
      undefined,
      false,
    ),
  );
  it(
    "a payout under a reference nobody told us yet is ours as soon as its record says so",
    trial(
      async (world) => {
        await ensureStatements(world);
        const shop = await paidShop(world);
        await sold(world, shop);
        await world.pass(HELD_FOR + DAY / 2);
        await prepare(world);
        const { id } = await onlyPayout(world, shop);
        amend(world, today(world), (lines) =>
          lines.map((line) => (line.kind === "payout" ? { ...line, reference: null } : line)),
        );
        world.script.payout = async (its) => {
          await its();
          throw new PartnerUnreachable("a test whose partner's answers are lost");
        };
        await sendNow(world, await operator(world, "admin"), [id]);
        await nextDay(world);
        expect(await onlyPayout(world, shop)).toMatchObject({ state: "submitted" });
        const found = await onlyDifference(world);
        expect(found).toMatchObject({ movement: "payout", kind: "partner_only", theirs: 15_000, settled: false });
        world.script.payout = null;
        await world.pass(6 * HOUR);
        expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", amount: 15_000 });
        expect(await onlyDifference(world)).toEqual({ ...found, settled: true });
      },
      { messages: false, answers: true },
    ),
  );
  it(
    "what came and went back under one reference moved nothing, and past a hundred times it's said once, whole",
    trial(async (world) => {
      await paid(world);
      const line = {
        ...({ direction: "out", currency: "XOF", merchant: null, reference: null } as const),
        effectiveAt: world.now().epochMicroseconds,
      };
      const moved = (providerReference: string, amounts: readonly number[]): StatementLine[] =>
        amounts.map((amount) => ({
          ...{ ...line, kind: "withdrawal", providerReference, amount: Math.abs(amount) },
          direction: amount < 0 ? "out" : "in",
        }));
      amend(world, today(world), (lines) => [
        ...lines,
        ...moved("SIM-WDR-BACK", [-5_000, 5_000]),
        ...moved("SIM-WDR-PART", [-5_000, 2_000]),
        ...Array.from({ length: 101 }, () => ({
          ...line,
          kind: "fee" as const,
          providerReference: "SIM-FEE",
          amount: 10,
        })),
      ]);
      await nextDay(world);
      expect(
        (await differencesOf(world)).map(({ movement, theirs, times }) => [movement, theirs, times]).sort(),
      ).toEqual([
        ["fee", 1_010, 1],
        ["other", 3_000, 1],
      ]);
      expect(await compared(world, today(world, -1))).toMatchObject({ lines: 106, same: 3 });
    }),
  );
});

describe("the money that goes back while a difference is open (T39, T41; F13)", () => {
  const states = async (world: PaymentWorld, debit: string | null) =>
    (await world.refunds(debit ?? "")).map(({ state, amount }) => [state, amount]);
  it(
    "of a payment its statement doesn't have: the refund waits for a later one that does",
    trial(async (world) => {
      const { order, payment, end } = await paid(world);
      await world.plays.misstate(payment.theirs ?? "", "collection", null);
      await nextDay(world);
      const found = await onlyDifference(world);
      await end("buyer_cancelled");
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["due", 15_000]]);
      expect(world.askedBack).toEqual([]);
      const { epochMicroseconds: effectiveAt } = world.now();
      amend(world, today(world), (lines) => [
        ...lines,
        {
          ...{ kind: "collection", direction: "in", currency: "XOF", merchant: null, amount: 15_000 },
          ...{ providerReference: payment.theirs ?? "", reference: payment.reference, effectiveAt },
        },
      ]);
      await nextDay(world);
      expect(await onlyDifference(world)).toMatchObject({ id: found.id, settled: true });
      await world.pass(HOUR);
      expect(await states(world, payment.debit)).toEqual([["confirmed", 15_000]]);
      expect(await world.payment(order)).toMatchObject({ state: "confirmed" });
    }),
  );
  it(
    "of a second debit whose payment the partner lacks: it may be the only one, under another reference",
    trialOn(sql)(
      async (world) => {
        const { order, say } = await asked(world);
        world.record(say());
        await world.tell(say());
        await world.pass(MINUTE);
        expect(await world.payment(order)).toMatchObject({ state: "confirmed", pays: true });
        const again = say({ providerReference: "SIM-PAY-RENAMED" });
        world.record(again);
        amend(world, today(world), () => [
          {
            ...{ kind: "collection", direction: "in", amount: 15_000, currency: "XOF", merchant: again.merchant },
            ...{ providerReference: again.providerReference, reference: again.reference },
            effectiveAt: again.effectiveAt ?? 0n,
          },
        ]);
        await nextDay(world);
        await world.pass(HOUR);
        const [first, second] = await world.payments(order);
        expect(second).toMatchObject({ state: "confirmed", repeats: first?.id, theirs: "SIM-PAY-RENAMED" });
        expect((await differencesOf(world)).filter(({ settled }) => !settled)).toMatchObject([
          { movement: "payment", kind: "ours_only", ours: 15_000 },
        ]);
        expect(await states(world, second?.debit ?? null)).toEqual([["due", 15_000]]);
        expect(world.askedBack).toEqual([]);
      },
      undefined,
      false,
    ),
  );
  it(
    "of a payment that a first refund may have left twice: the next one waits; one that kept more keeps none",
    trial(async (world) => {
      const [twice, more] = [await paid(world), await paid(world)];
      await twice.price(12_000);
      await world.plays.misstate(more.payment.theirs ?? "", "collection", 16_000);
      await world.pass(HOUR);
      expect(await states(world, twice.payment.debit)).toEqual([["confirmed", 3_000]]);
      amend(world, today(world), (lines) => [
        ...lines,
        { ...lineOf(lines, "refund"), providerReference: "SIM-REF-AGAIN" },
      ]);
      await nextDay(world);
      expect((await differencesOf(world)).map(({ movement, kind }) => [movement, kind]).sort()).toEqual([
        ["payment", "amount"],
        ["refund", "twice"],
      ]);
      await twice.end("not_supplied");
      await more.end("buyer_cancelled");
      await world.pass(HOUR);
      expect(await states(world, twice.payment.debit)).toEqual([
        ["confirmed", 3_000],
        ["due", 12_000],
      ]);
      expect(await states(world, more.payment.debit)).toEqual([["confirmed", 15_000]]);
    }),
  );
});

describe("a difference the partner's own word shows, before any statement (T34; F13)", () => {
  it(
    "a debit nobody asked for: found when it's told, and the day's statement joins it",
    trial(async (world) => {
      const its = await world.plays.debitUnasked(null, 9_000);
      await world.pass(MINUTE);
      const found = await onlyDifference(world);
      expect(found).toMatchObject({ kind: "partner_only", movement: "payment", theirs: 9_000, shown: null });
      await nextDay(world);
      expect(await onlyDifference(world)).toEqual({ ...found, shown: today(world, -1) });
      expect(await differenceSteps(world, found.id)).toEqual(["found"]);
      expect((await world.payments(null)).map(({ theirs }) => theirs)).toEqual([its]);
    }),
  );
  it(
    "a payment that took another sum than asked, and a refund made for another than ours",
    scripted(async (world) => {
      const { order, say } = await asked(world);
      await world.tell(say({ amount: 14_000 }));
      await world.work();
      expect(await differencesOf(world)).toMatchObject([
        { movement: "payment", kind: "amount", ours: 15_000, recorded: false, theirs: 14_000, shown: null },
      ]);
      world.script.answer = null;
      const sale = await paid(world);
      world.holdRefunds();
      await sale.end("buyer_cancelled");
      await world.pass(MINUTE);
      const [refund] = await world.refunds(sale.payment.debit ?? "");
      if (refund === undefined) throw new Error("no refund");
      const less = world.refundMovement(refund, await world.merchantOf(sale.order), { amount: 5_000 });
      await world.tell(less);
      world.recordRefund(less);
      await world.pass(5 * MINUTE);
      expect((await world.refunds(sale.payment.debit ?? ""))[0]).toMatchObject({ trouble: "mismatch" });
      const [, second] = await differencesOf(world);
      expect(second).toMatchObject({
        movement: "refund",
        kind: "amount",
        ours: 15_000,
        recorded: false,
        theirs: 5_000,
      });
      expect(second?.shown).toBeNull();
      expect(await world.payment(order)).toMatchObject({ pays: false });
    }),
  );
  it(
    "ends when the partner's next word says what we have",
    scripted(async (world) => {
      const sale = await paid(world);
      world.holdRefunds();
      await sale.end("buyer_cancelled");
      await world.pass(MINUTE);
      const [refund] = await world.refunds(sale.payment.debit ?? "");
      if (refund === undefined) throw new Error("no refund");
      const say = async (over: Partial<Movement>) => {
        const movement = world.refundMovement(refund, merchant, over);
        await world.tell(movement);
        world.recordRefund(movement);
        await world.pass(5 * MINUTE);
      };
      const merchant = await world.merchantOf(sale.order);
      await say({ amount: 5_000 });
      const found = await onlyDifference(world);
      expect(found).toMatchObject({ kind: "amount", theirs: 5_000, settled: false });
      await say({});
      expect(await onlyDifference(world)).toEqual({ ...found, settled: true });
      expect(await differenceSteps(world, found.id)).toEqual(["found", "settled"]);
      expect((await world.refunds(sale.payment.debit ?? ""))[0]).toMatchObject({ state: "confirmed", trouble: null });
    }),
  );
});

describe("the money a difference holds (spec §16, F13; FQ124)", () => {
  /** What a sale's shop reads of its share now. */
  const shareNow = (world: PaymentWorld, order: string) =>
    world.sql.begin(async (tx) => shareOf(tx, order, world.now()));
  /** What holds it, for finance: each with where it's followed. */
  const holdsOf = async (world: PaymentWorld, order: string) =>
    (await world.sql.begin(async (tx) => saleMoney(tx, order, world.now()))).own_holds;
  const HELD = { state: "held", reasons: ["partner_difference"] };

  it(
    "is that sale's alone, until it's settled: its payout leaves without it, and the next pays it",
    trial(async (world) => {
      await ensureStatements(world);
      const shop = await paidShop(world);
      const [held, free] = [await sold(world, shop), await sold(world, shop, 12_000)];
      const its = held.payment.theirs ?? "";
      await world.plays.misstate(its, "collection", null);
      await world.pass(HELD_FOR + DAY / 2);
      const found = await onlyDifference(world);
      expect(await shareNow(world, held.order)).toMatchObject(HELD);
      expect(await holdsOf(world, held.order)).toMatchObject([{ reason: "partner_difference", id: found.id }]);
      expect(await shareNow(world, free.order)).toMatchObject({ state: "payable", reasons: [] });
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      expect(payout.pays).toEqual([free.order]);
      const admin = await operator(world, "admin");
      await sendNow(world, admin, [payout.id]);
      await world.pass(HOUR);
      amend(world, today(world), (lines) => [
        ...lines,
        {
          ...{ kind: "collection", direction: "in", currency: "XOF", merchant: null },
          ...{ providerReference: its, reference: held.payment.reference, amount: 15_000 },
          effectiveAt: world.now().epochMicroseconds - 1n,
        },
      ]);
      await nextDay(world);
      expect(await onlyDifference(world)).toMatchObject({ id: found.id, settled: true });
      expect(await shareNow(world, held.order)).toMatchObject({ state: "payable", reasons: [] });
      await world.pass(DAY / 2);
      await prepare(world);
      expect((await payoutsOf(world, shop)).map(({ pays }) => pays)).toEqual([[free.order], [held.order]]);
    }),
  );
  it(
    "found once its payout was previewed: what was previewed doesn't leave",
    trial(async (world) => {
      await ensureStatements(world);
      const shop = await paidShop(world);
      const [held, free] = [await sold(world, shop), await sold(world, shop, 12_000)];
      const admin = await operator(world, "admin");
      await world.plays.misstate(held.payment.theirs ?? "", "collection", 14_000);
      const day = today(world);
      const comes = holdBack(world, day);
      await world.pass(HELD_FOR + DAY / 2);
      await prepare(world);
      const payout = await onlyPayout(world, shop);
      expect(payout.pays).toEqual([held.order, free.order]);
      const read = await preview(world, admin, [payout.id]);
      comes();
      await lookNow(world);
      expect(await onlyDifference(world)).toMatchObject({ kind: "amount", theirs: 14_000, shown: day });
      expect(await refusal(send(world, admin, read["preview_id"]))).toEqual([409, "PREVIEW_STALE"]);
      await sendNow(world, admin, [payout.id]);
      await world.pass(HOUR);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", amount: 12_000, pays: [free.order] });
      expect(await shareNow(world, held.order)).toMatchObject(HELD);
    }),
  );
  it(
    "is nothing any more once its payout has left",
    trial(async (world) => {
      await ensureStatements(world);
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR + DAY / 2);
      await prepare(world);
      await sendNow(world, await operator(world, "admin"), [(await onlyPayout(world, shop)).id]);
      await world.pass(HOUR);
      const { theirs } = await onlyPayout(world, shop);
      await world.plays.misstate(theirs ?? "", "payout", 14_000);
      await nextDay(world);
      expect(await onlyDifference(world)).toMatchObject({
        movement: "payout",
        kind: "amount",
        ours: 15_000,
        theirs: 14_000,
      });
      expect(await shareNow(world, sale.order)).toMatchObject({ state: "paid", reasons: [] });
    }),
  );
  it(
    "is a refused payout's whole, when a statement has it: its sales aren't paid again meanwhile",
    trial(
      async (world) => {
        await ensureStatements(world);
        const shop = await paidShop(world);
        const [one, two] = [await sold(world, shop), await sold(world, shop, 12_000)];
        const admin = await operator(world, "admin");
        await world.pass(HELD_FOR + DAY / 2);
        await prepare(world);
        const first = await onlyPayout(world, shop);
        await world.plays.play("payout", first.reference, "refused");
        await sendNow(world, admin, [first.id]);
        await world.pass(HOUR);
        expect((await payoutsOf(world, shop))[0]).toMatchObject({ state: "refused" });
        // Its statement has it all the same.
        const line = { kind: "payout", direction: "out", currency: "XOF", merchant: shop.merchant } as const;
        const at = world.now().epochMicroseconds;
        amend(world, today(world), (lines) => [
          ...lines,
          {
            ...line,
            providerReference: "SIM-VER-AFTERALL",
            reference: first.reference,
            amount: 27_000,
            effectiveAt: at,
          },
        ]);
        await nextDay(world);
        const found = await onlyDifference(world);
        expect(found).toMatchObject({ movement: "payout", kind: "partner_only", ours: null, theirs: 27_000 });
        for (const { order } of [one, two]) {
          expect(await shareNow(world, order)).toMatchObject(HELD);
          expect(await holdsOf(world, order)).toMatchObject([{ reason: "partner_difference" }]);
        }
        await world.pass(DAY);
        await prepare(world);
        expect(
          (await payoutsOf(world, shop)).filter(({ state }) => state !== "refused" && state !== "dropped"),
        ).toEqual([]);
      },
      undefined,
      false,
    ),
  );
});

describe("a statement and something else at once (T24, T55; ADR-077)", () => {
  const HEARD_AT_ONCE = ["the message", "the statement's line"] as const;
  for (const first of HEARD_AT_ONCE)
    it(
      `${first} first, of two that tell of one payment: it's recorded once`,
      trial(
        async (world) => {
          const order = await world.order();
          await world.start(order);
          const payment = await world.payment(order);
          const comes = holdBack(world, today(world));
          await nextDay(world);
          comes();
          const [its] = await world.sql<[{ ref: string; at: Date; merchant: string }]>`
            SELECT provider_reference AS ref, settles_at AS at, merchant FROM app.simulated_movement WHERE reference = ${payment.reference}`;
          const effectiveAt = BigInt(its.at.getTime()) * 1000n;
          const told = () =>
            world.tell(world.movement(payment, its.merchant, { providerReference: its.ref, effectiveAt }));
          const line = async () => {
            await lookNow(world);
          };
          const message = async () => {
            await told();
            await world.work();
          };
          await inTurn(world, order, first === "the message" ? [message, line] : [line, message]);
          await world.pass(MINUTE);
          const after = await world.payment(order);
          expect(after).toMatchObject({ state: "confirmed", pays: true, taken: 15_000 });
          expect(await world.sql.begin((tx) => entriesOf(tx, after.debit ?? ""))).toMatchObject([
            { kind: "payment_confirmed" },
          ]);
          const day = today(world, -1);
          expect(await compared(world, day)).toEqual({
            lines: 1,
            same: 1,
            theirs: 15_000,
            ours: 15_000,
            compared: true,
          });
          expect(await differencesOf(world)).toEqual([]);
        },
        { messages: false, answers: false },
      ),
    );

  for (const first of ["the difference", "the sending"] as const)
    it(
      `${first} first, of a payout sent while a difference is found about its sale`,
      trial(async (world) => {
        await ensureStatements(world);
        const shop = await paidShop(world);
        const sale = await sold(world, shop);
        const admin = await operator(world, "admin");
        await world.plays.misstate(sale.payment.theirs ?? "", "collection", 14_000);
        const comes = holdBack(world, today(world));
        await world.pass(HELD_FOR + DAY / 2);
        await prepare(world);
        const payout = await onlyPayout(world, shop);
        const read = await preview(world, admin, [payout.id]);
        comes();
        let answer = 0;
        const sending = async () => {
          answer = (await send(world, admin, read["preview_id"])).statusCode;
        };
        const finding = () => lookNow(world);
        await inTurn(world, sale.order, first === "the difference" ? [finding, sending] : [sending, finding]);
        await world.pass(HOUR);
        expect(await onlyDifference(world)).toMatchObject({ kind: "amount", theirs: 14_000, settled: false });
        if (first === "the difference") {
          expect(answer).toBe(409);
          expect(world.sentOut).toEqual([]);
        } else {
          expect(answer).toBe(201);
          expect(await onlyPayout(world, shop)).toMatchObject({ state: "confirmed", amount: 15_000 });
        }
      }),
    );

  it(
    "stopped between two of its movements, the comparison goes on where it was",
    trial(async (world) => {
      const sales = [await paid(world), await paid(world)];
      const byReference = sales.toSorted((a, b) => ((a.payment.theirs ?? "") < (b.payment.theirs ?? "") ? -1 : 1));
      for (const { payment } of sales) await world.plays.misstate(payment.theirs ?? "", "collection", 14_000);
      const comes = holdBack(world, today(world));
      await nextDay(world);
      comes();
      await lookIsDue(world);
      expect(await turn(world)).not.toBe("idle");
      const dying = appSql(4);
      const stopped = async () => {
        await turn(world, { sql: dying }).catch(() => undefined);
      };
      await inTurn(world, byReference[1]?.order ?? "", [stopped], () => dying.end({ timeout: 0 }));
      expect(await differencesOf(world)).toHaveLength(1);
      expect(await compared(world, today(world, -1))).toMatchObject({ same: null, compared: false });
      await world.pass(HOUR);
      expect(await differencesOf(world)).toMatchObject([
        { kind: "amount", ours: 15_000, theirs: 14_000, times: 1 },
        { kind: "amount", ours: 15_000, theirs: 14_000, times: 1 },
      ]);
      for (const { id } of await differencesOf(world))
        expect(await differenceSteps(world, id)).toEqual(["found", "asked", "answered 1"]);
      expect(await compared(world, today(world, -1))).toMatchObject({ lines: 2, same: 0, compared: true });
    }),
  );
  it(
    "one of its movements that fails hides none of the others, and the day isn't compared before it's looked at",
    trial(async (world) => {
      for (const { payment } of [await paid(world), await paid(world)])
        await world.plays.misstate(payment.theirs ?? "", "collection", 14_000);
      const comes = holdBack(world, today(world));
      await nextDay(world);
      comes();
      await lookIsDue(world);
      await turn(world);
      // The job claimed, its statement read, our day closed: the next time the clock is read is for the first movement.
      let reads = 0;
      const clock: Pick<PaymentWorld["clock"], "sample" | "wall"> = {
        wall: (tx) => world.clock.wall(tx),
        sample: (tx) => {
          reads += 1;
          if (reads === 5) throw new Error("a fault of the test's");
          return world.clock.sample(tx);
        },
      };
      await turn(world, { clock });
      expect(await differencesOf(world)).toHaveLength(1);
      const day = today(world, -1);
      expect(await compared(world, day)).toMatchObject({ same: null, compared: false });
      await world.pass(HOUR);
      expect(await differencesOf(world)).toHaveLength(2);
      expect(await compared(world, day)).toMatchObject({ lines: 2, same: 0, compared: true });
    }),
  );
  it(
    "done twice, by a worker thought lost and by the one that took over: once",
    trial(async (world) => {
      const sale = await paid(world);
      await world.plays.misstate(sale.payment.theirs ?? "", "collection", 14_000);
      const comes = holdBack(world, today(world));
      await nextDay(world);
      comes();
      await lookIsDue(world);
      await turn(world);
      const lost = async () => {
        await turn(world);
      };
      const taking = async () => {
        world.clock.advance(HOUR / 2);
        await world.work();
      };
      await inTurn(world, sale.order, [lost, taking]);
      await world.pass(MINUTE);
      const found = await onlyDifference(world);
      expect(found).toMatchObject({ kind: "amount", theirs: 14_000 });
      expect(await differenceSteps(world, found.id)).toEqual(["found", "asked", "answered 1"]);
      expect(await world.sql`SELECT 1 FROM app.account_day`).toHaveLength(1);
      expect(await compared(world, today(world, -1))).toMatchObject({
        lines: 1,
        same: 0,
        theirs: 14_000,
        ours: 15_000,
      });
    }),
  );
});
