// Money that comes in or leaves the account at the partner with no line on any statement (spec §16; S12; F13; T9, T24,
// T34, T40, T42, T43; FQ127; ADR-077; docs/plans/stage-4-off-statement.md): a day that begins with another sum than the
// one before ended with is a difference like the others, until two people settle it. ./never-had-statements.test.ts has
// what it keeps from leaving again, and ./statement-random.test.ts weeks of them among all the rest. After each test our
// books add up, and they're the partner's too, payment by payment.
import { accountLock, ensureStatements, type StatementLine } from "@monbro/api/testing";
import { randomUUID } from "node:crypto";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { send } from "../support/money-cases.ts";
import { answered, people, readAs, refusal, someone, type Json } from "./asks.ts";
import {
  attachAnswer,
  correct,
  decided,
  deciding,
  journal,
  lineFor,
  lineOf,
  NOTHING,
  offered,
  proposed,
  proposing,
  readDifference,
  stated,
  two,
} from "./correction-world.ts";
import { CLOSED, KINDS, lost, payoutLost, pressed } from "./never-had-world.ts";
import { removeOrders } from "./orders.ts";
import { asked, DAY, HOUR, inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import {
  amend,
  changes,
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
  type SeenDifference,
} from "./statement-world.ts";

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

const trial = trialOn(sql);
/** Where what the partner answers of a refund or a payout is what a test wrote. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trial(body, undefined, false);

/** What Studio reads of a day's statement: the state, the differences it showed, and the gap at its start. */
const dayAsRead = async (world: PaymentWorld, who: string, day: string) => {
  const list = await answered(world, who, "listStudioStatements", "/v1/studio/statements?limit=50");
  const its = (list["items"] as Json[]).find((one) => one["day"] === day);
  if (its === undefined) throw new Error(`no statement of ${day}`);
  const page = await answered(world, who, "getStudioStatement", `/v1/studio/statements/${String(its["id"])}`);
  return [page["state"], page["open_differences"], page["opening_gap_xof"], page["gap_xof"]];
};
/** What Studio reads that a day began with more than the one before had ended with, or less, that no line says. */
const beganWith = async (world: PaymentWorld, day: string) => {
  const { provider, environment } = world.partner;
  const [its] = await world.sql<{ id: string }[]>`
    SELECT id FROM app.partner_statement
    WHERE day = ${day} AND provider = ${provider} AND environment = ${environment}`;
  const page = `/v1/studio/statements/${its?.id ?? ""}`;
  return (await answered(world, await someone(world, "finance"), "getStudioStatement", page))["off_statement_xof"];
};
/** Each one found, the first found first: the day that shows it, its sum, and whether it's settled. */
const found = async (world: PaymentWorld) =>
  (await differencesOf(world)).map(({ movement, shown, theirs, settled }) => [movement, shown, theirs, settled]);
/** The one that isn't settled. */
const open = async (world: PaymentWorld): Promise<SeenDifference> => {
  const [its, ...others] = (await differencesOf(world)).filter(({ settled }) => !settled);
  if (its === undefined || others.length > 0) throw new Error(`${String(others.length + 1)} open, or none`);
  return its;
};
/** What two people may do about one now. */
const kindsOf = async (world: PaymentWorld, who: string, { id }: Pick<SeenDifference, "id">) =>
  Object.keys(offered(await readDifference(world, who, id)));
/** Our side alone, or whatever there is for money that came in, or that left. */
const OURS = ["keep_ours"];
const IN = ["keep_ours", "own_money"];
const ANY = ["keep_ours", "partner_fee", "loss"];
/** What the partner may say of a refund or a payout that isn't done. */
const PENDING = { status: "pending", effectiveAt: null } as const;
const FAILED = { status: "failed", code: "REFUSED", effectiveAt: null } as const;
/** The first of its kind, whatever else was found. */
async function offStatement(world: PaymentWorld): Promise<SeenDifference> {
  const its = (await differencesOf(world)).find(({ movement }) => movement === "off_statement");
  if (its === undefined) throw new Error("not found");
  return its;
}
/** The account's own lock, as a comparison and a correction take it. */
const accountHeld = (world: PaymentWorld) => (tx: TransactionSql) => accountLock(tx, world.partner);
/** How one was settled. */
const settledBy = async (world: PaymentWorld, { id }: SeenDifference) =>
  (await world.sql<{ by: string | null }[]>`SELECT settled_by AS by FROM app.difference WHERE id = ${id}`)[0]?.by;

interface OfAnother {
  readonly reference: string;
  readonly xof: number;
  readonly day?: string;
  readonly compared?: boolean;
}
/** What another account than the world's changed by with no line on `day`, whose statement is `compared`, or not yet. */
async function another(
  world: PaymentWorld,
  [provider = "", environment = ""]: readonly string[],
  { reference, xof, day = today(world, -1), compared: seen = false }: OfAnother,
) {
  const id = `dif_${reference}`;
  await world.sql`
    WITH began AS (SELECT ${day}::date AS day, ${day}::timestamp AT TIME ZONE 'UTC' AS at, ''::bytea AS raw), said AS (
      INSERT INTO app.partner_statement (id, provider, environment, simulated, day, opening_xof, closing_xof, lines, raw,
                                         digest, received_at, compared_at, same_lines)
      SELECT ${`stm_${reference}`}, ${provider}, ${environment}, true, day, ${xof}, ${xof}, 0, raw,
             encode(sha256(raw), 'hex'), at + interval '1 day', CASE WHEN ${seen} THEN at + interval '1 day' END,
             CASE WHEN ${seen} THEN 0 END
      FROM began
      RETURNING id)
    INSERT INTO app.difference (id, reference, provider, environment, simulated, movement, provider_reference, direction,
                                kind, statement_id, day, partner_xof, partner_times, partner_at, opened_at, updated_at,
                                version)
    SELECT ${id}, ${reference}, ${provider}, ${environment}, true, 'off_statement', ${day}, ${xof > 0 ? "in" : "out"},
           'partner_only', said.id, day, ${Math.abs(xof)}, 1, at, at, at, 1
    FROM began, said`;
  return { id };
}

type Two = Awaited<ReturnType<typeof two>>;
/** The same line, two days later. */
const twoDaysOn = (line: StatementLine): StatementLine => ({
  ...line,
  effectiveAt: line.effectiveAt + 2n * 86_400_000_000n,
});
/** The two that aren't settled, the first found first. */
async function openTwo(world: PaymentWorld): Promise<readonly [SeenDifference, SeenDifference]> {
  const [first, second, ...others] = (await differencesOf(world)).filter(({ settled }) => !settled);
  if (first === undefined || second === undefined || others.length > 0) throw new Error("not two");
  return [first, second];
}
/**
 * `sale` is paid back on no line of its day's statement, then as much leaves with none: our books have that money as gone
 * already, whatever else they miss, so it isn't written off, before the refund is settled nor after. Gives the second.
 */
async function goneAlready(world: PaymentWorld, who: Two, sale: Awaited<ReturnType<typeof paid>>) {
  await sale.end("buyer_cancelled");
  await world.pass(10 * MINUTE);
  amend(world, today(world), (lines) => lines.filter(({ kind }) => kind !== "refund"));
  changes(world, today(world, 1), -15_000);
  await nextDay(world);
  await nextDay(world);
  const [refund, off] = await openTwo(world);
  expect([refund.movement, off.movement]).toEqual(["refund", "off_statement"]);
  expect(await kindsOf(world, who.author, off)).toEqual(OURS);
  await correct(world, who, refund.id, "keep_ours");
  expect(await kindsOf(world, who.author, off)).toEqual(OURS);
  return off;
}
/** The account begins the next day with `xof` less, with no line, and two people may say that it's a fee: they do. */
async function feeTaken(world: PaymentWorld, who: Two, xof: number) {
  changes(world, today(world, 1), -xof);
  await nextDay(world);
  await nextDay(world);
  const its = await open(world);
  expect(its).toMatchObject({ movement: "off_statement", theirs: xof });
  expect(await kindsOf(world, who.author, its)).toEqual(ANY);
  await correct(world, who, its.id, "partner_fee");
}

/** A payment of 15 000, whose day's statement comes; then the account begins the next day with `xof` more, or less. */
async function changed(world: PaymentWorld, xof: number) {
  await ensureStatements(world);
  await paid(world);
  await nextDay(world);
  const day = today(world);
  changes(world, day, xof);
  await nextDay(world);
  return { day, its: await onlyDifference(world) };
}

describe("a day begins with what the one before ended with (spec §16; T40)", () => {
  it(
    "money that left between the two is a difference: about nothing of ours, and it holds no sale",
    trial(async (world) => {
      const { day, its } = await changed(world, -10_000);
      expect(its).toMatchObject({
        ...{ movement: "off_statement", kind: "partner_only", ours: null, recorded: null, theirs: 10_000, times: 1 },
        ...{ settled: false, shown: day, about: null },
      });
      const finance = await someone(world, "finance");
      const read = await readDifference(world, finance, its.id);
      expect(read).toMatchObject({
        ...{ state: "open", day, gap_xof: -10_000, blocks: [], can_check: false, corrections: [] },
        partner: { direction: "out", amount_xof: 10_000, times: 1, at: `${day}T00:00:00.000Z` },
        history: [{ kind: "found" }],
      });
      // The partner named nothing: what stands in the reference's place is ours alone (T9).
      expect(Object.keys(read["partner"] as Json)).not.toContain("reference");
      for (const about of ["ours", "payment", "refund", "payout", "give_back_xof", "options_wait_for", "first_day"])
        expect(read, about).not.toHaveProperty(about);
      // That day has it, the one before agrees, and those after only read the gap that it left.
      await nextDay(world);
      expect(await dayAsRead(world, finance, today(world, -3))).toEqual(["agrees", 0, 0, 0]);
      expect(await dayAsRead(world, finance, day)).toEqual(["differs", 1, -10_000, -10_000]);
      expect(await dayAsRead(world, finance, today(world, -1))).toEqual(["agrees", 0, -10_000, -10_000]);
      const days = [today(world, -3), day, today(world, -1)];
      expect(await Promise.all(days.map((each) => beganWith(world, each)))).toEqual([undefined, -10_000, undefined]);
      expect(await found(world)).toHaveLength(1);
      // The partner can't be asked about it: it's no movement that it named.
      const path = `/v1/studio/differences/${its.id}/reconcile`;
      const asks = answered(world, finance, "reconcileStudioDifference", path, { reason: "D’où vient-il ?" });
      expect(await asks).toMatchObject({ reply: "nothing_to_ask", difference: { state: "open" } });
      const overview = await answered(world, finance, "getStudioMoneyHealth", "/v1/studio/money-health");
      expect(overview).toMatchObject({ open_differences: 1, oldest_open_difference: { id: its.id } });
    }),
  );
  it(
    "money that came in is one too, that nobody paid: our side may stand, or it's Mon Bro's own",
    trial(async (world) => {
      const { day, its } = await changed(world, 2_500);
      expect(its).toMatchObject({ movement: "off_statement", kind: "partner_only", theirs: 2_500, shown: day });
      const read = await readDifference(world, await someone(world, "finance"), its.id);
      expect(read).toMatchObject({ gap_xof: 2_500, partner: { direction: "in" }, blocks: [] });
      expect(read).not.toHaveProperty("give_back_xof");
      expect(Object.keys(offered(read))).toEqual(IN);
    }),
  );
  it(
    "the first one with nothing: what was there before Mon Bro's first payment is found that day",
    trial(async (world) => {
      const first = today(world);
      await ensureStatements(world);
      changes(world, first, 100_000);
      await paid(world);
      await world.plays.charge(75);
      await nextDay(world);
      const [fee, off, ...more] = await differencesOf(world);
      expect([fee, off, more]).toMatchObject([
        { movement: "fee", theirs: 75 },
        { movement: "off_statement", shown: first, theirs: 100_000 },
        [],
      ]);
      // It says that no day came before, which the fee of that day has nothing to do with.
      const finance = await someone(world, "finance");
      expect((await readDifference(world, finance, off?.id ?? ""))["first_day"]).toBe(true);
      expect(await readDifference(world, finance, fee?.id ?? "")).not.toHaveProperty("first_day");
      // The day after begins where it ended, on both sides.
      await nextDay(world);
      expect(await found(world)).toHaveLength(2);
      // Another account's day isn't the one before.
      const its = { reference: "AAAA-2234", xof: 500, day: today(world, -3) };
      await another(world, [world.partner.provider, "another_place"], its);
      expect((await readDifference(world, finance, off?.id ?? ""))["first_day"]).toBe(true);
    }),
  );
  it(
    "beside a line of that day that nothing explains: each is a difference of its own",
    trial(async (world) => {
      await ensureStatements(world);
      await paid(world);
      await nextDay(world);
      const day = today(world);
      changes(world, day, -300);
      await world.plays.charge(75);
      // Even when the partner's own reference for the line is that very day.
      amend(world, day, (lines) => lines.map((line) => ({ ...line, providerReference: day })));
      await nextDay(world);
      expect(await found(world)).toEqual([
        ["fee", day, 75, false],
        ["off_statement", day, 300, false],
      ]);
      // The day's line is there, and lacks its equal; the change has none.
      expect(await compared(world, day)).toMatchObject({ lines: 1, same: 0 });
    }),
  );
  it(
    "the one before of the same partner, in the same environment: another account's days are its own",
    trial(async (world) => {
      await ensureStatements(world);
      await paid(world);
      await nextDay(world);
      const { provider, environment } = world.partner;
      const others = [
        ["another_partner", environment],
        [provider, "another_place"],
      ] as const;
      // Each ended this day with 1, and began the next with 5 000.
      for (const [index, [partner, place]] of others.entries())
        for (const [day, held] of [
          [today(world, -1), 1],
          [today(world), 5_000],
        ] as const)
          await world.sql`
            INSERT INTO app.partner_statement (id, provider, environment, simulated, day, opening_xof, closing_xof, lines,
                                               raw, digest, received_at, compared_at, same_lines)
            SELECT ${`stm_${String(index)}_${day}`}, ${partner}, ${place}, true, ${day}, ${held}, ${held}, 0,
                   raw, encode(sha256(raw), 'hex'), at, at, 0
            FROM (VALUES (''::bytea, (${day}::date + 2)::timestamp AT TIME ZONE 'UTC')) of (raw, at)`;
      await nextDay(world);
      expect(await found(world)).toEqual([]);
      expect(await beganWith(world, today(world, -1))).toBeUndefined();
      changes(world, today(world), -700);
      await nextDay(world);
      // Nor does what they hold more than we count say anything of what this one misses, nor a day of theirs not compared.
      for (const [index, account] of others.entries())
        await another(world, account, { reference: `AAAA-${String(index + 2)}234`, xof: 4_999 });
      const since = { reference: "AAAA-5234", xof: 4_999, day: today(world), compared: true };
      await another(world, [world.partner.provider, "another_place"], since);
      const [its] = (await differencesOf(world)).filter(({ theirs }) => theirs === 700);
      if (its === undefined) throw new Error("not found");
      expect(await kindsOf(world, await someone(world, "finance"), its)).toHaveLength(3);
    }),
  );
});

describe("whichever of the two statements comes last finds it, once (T55)", () => {
  it.each([
    ["the one it ended with", 0],
    ["the one it began with", 1],
  ])("%s is late", (_, late) =>
    trial(async (world) => {
      await ensureStatements(world);
      await paid(world);
      const days = [today(world), today(world, 1), today(world, 2)];
      changes(world, days[1] ?? "", -10_000);
      const comes = holdBack(world, days[late] ?? "");
      for (let night = 0; night < 3; night += 1) await nextDay(world);
      // The last day begins as the second ended, once both are here.
      expect(await found(world)).toEqual([]);
      const finance = await someone(world, "finance");
      expect(await dayAsRead(world, finance, days[2] ?? "")).toEqual(["agrees", 0, -10_000, -10_000]);
      comes();
      await lookNow(world);
      expect(await found(world)).toEqual([["off_statement", days[1], 10_000, false]]);
      expect(await dayAsRead(world, finance, days[1] ?? "")).toEqual(["differs", 1, -10_000, -10_000]);
      for (const night of [1, 2]) {
        await nextDay(world);
        expect(await found(world), `${String(night)} nights later`).toHaveLength(1);
      }
    })(),
  );
  const quiet = { messages: false, answers: true };
  it(
    "a debit of an earlier day is told late: the account is followed from that day on, so nothing came with no line",
    trial(async (world) => {
      await ensureStatements(world);
      const before = today(world);
      await world.plays.debitUnasked("mer_another", 4_000);
      await nextDay(world);
      const first = today(world);
      await world.start(await world.order());
      await nextDay(world);
      expect(await found(world)).toEqual([["off_statement", first, 4_000, false]]);
      // Until the statement of that earlier day is here, what was said of the first stays as it was.
      const comes = holdBack(world, before);
      quiet.messages = true;
      await world.pass(MINUTE);
      await nextDay(world);
      const changesFound = async () => (await found(world)).filter(([movement]) => movement === "off_statement");
      expect(await changesFound()).toEqual([["off_statement", first, 4_000, false]]);
      comes();
      await lookNow(world);
      expect(await changesFound()).toEqual([["off_statement", first, 4_000, true]]);
    }, quiet),
  );
  it(
    "the comparison done twice at once, by a worker thought lost and by the one that took over: once",
    trial(async (world) => {
      await ensureStatements(world);
      await paid(world);
      await nextDay(world);
      const day = today(world);
      changes(world, day, -10_000);
      const comes = holdBack(world, day);
      await nextDay(world);
      comes();
      await lookIsDue(world);
      await turn(world);
      await inTurn(world, accountHeld(world), [() => turn(world)], async () => {
        await world.sql`UPDATE app.job SET lease_until = clock_timestamp() - interval '1 hour' WHERE state = 'running'`;
      });
      await world.work();
      expect(await found(world)).toEqual([["off_statement", day, 10_000, false]]);
    }),
  );
});

describe("each night's change stays until two people settle it, whatever goes the other way since (T34, T40)", () => {
  it(
    "the same sum put back is another: it may be somebody else's money, and neither is written off meanwhile",
    trial(async (world) => {
      const { day, its } = await changed(world, -10_000);
      const finance = await someone(world, "finance");
      expect(await kindsOf(world, finance, its)).toEqual(["keep_ours", "partner_fee", "loss"]);
      const back = today(world);
      changes(world, back, 10_000);
      await nextDay(world);
      expect(await found(world)).toEqual([
        ["off_statement", day, 10_000, false],
        ["off_statement", back, 10_000, false],
      ]);
      expect(await differenceSteps(world, its.id)).toEqual(["found"]);
      expect(await dayAsRead(world, finance, day)).toEqual(["differs", 1, -10_000, -10_000]);
      expect(await dayAsRead(world, finance, back)).toEqual(["differs", 1, 0, 0]);
      // What came may be named as Mon Bro's own, on a proof: what left then misses again, and is a loss of its own.
      for (const each of await differencesOf(world))
        expect(await kindsOf(world, finance, each), String(each.shown)).toEqual(each.id === its.id ? OURS : IN);
    }),
  );
  it(
    "found together, when their statements come at once: one for each night, that says what its day began with",
    trial(async (world) => {
      await ensureStatements(world);
      await paid(world);
      await nextDay(world);
      const [first, second] = [today(world), today(world, 1)];
      changes(world, first, -10_000);
      changes(world, second, 10_000);
      const comes = holdBack(world, first);
      await nextDay(world);
      await nextDay(world);
      // While the first misses, nothing says how the second should have begun.
      expect([await found(world), await beganWith(world, second)]).toEqual([[], undefined]);
      comes();
      await lookNow(world);
      expect(await found(world)).toEqual([
        ["off_statement", first, 10_000, false],
        ["off_statement", second, 10_000, false],
      ]);
      const finance = await someone(world, "finance");
      expect(await dayAsRead(world, finance, first)).toEqual(["differs", 1, -10_000, -10_000]);
      expect(await dayAsRead(world, finance, second)).toEqual(["differs", 1, 0, 0]);
      expect([await beganWith(world, first), await beganWith(world, second)]).toEqual([-10_000, 10_000]);
    }),
  );
  it(
    "another sum is another too, and the day has the gap that both leave",
    trial(async (world) => {
      const { day } = await changed(world, -10_000);
      const later = today(world);
      changes(world, later, 9_000);
      await nextDay(world);
      expect(await found(world)).toEqual([
        ["off_statement", day, 10_000, false],
        ["off_statement", later, 9_000, false],
      ]);
      const finance = await someone(world, "finance");
      expect(await dayAsRead(world, finance, today(world, -1))).toEqual(["differs", 1, -1_000, -1_000]);
    }),
  );
});

describe("what left is written off only when our books miss it (T38, T40; FQ127)", () => {
  it(
    "not when it came back in one sum with another's: before the return is settled, nor after",
    trial(async (world) => {
      const { its: first } = await changed(world, -5_000);
      changes(world, today(world), -3_000);
      await nextDay(world);
      const [, second] = await differencesOf(world);
      if (second === undefined) throw new Error("one alone");
      const who = await two(world);
      // Each is missing beside the other.
      for (const each of [first, second]) expect(await kindsOf(world, who.author, each)).toEqual(ANY);
      changes(world, today(world), 8_000);
      await nextDay(world);
      const back = (await differencesOf(world)).at(-1);
      if (back === undefined || back.id === second.id) throw new Error("no return");
      for (const each of [first, second, back])
        expect(await kindsOf(world, who.author, each), String(each.shown)).toEqual(each === back ? IN : OURS);
      await correct(world, who, back.id, "keep_ours");
      for (const each of [first, second])
        expect(await kindsOf(world, who.author, each), String(each.shown)).toEqual(OURS);
    }),
  );
  it(
    "not when a part of it came back and is the partner's by its own answer: they miss the rest alone",
    trial(async (world) => {
      const { its } = await changed(world, -10_000);
      const who = await two(world);
      changes(world, today(world), 4_000);
      await nextDay(world);
      const [, back] = await differencesOf(world);
      if (back === undefined) throw new Error("no return");
      await correct(world, who, back.id, "keep_ours");
      expect(await kindsOf(world, who.author, its)).toEqual(OURS);
    }),
  );
  it(
    "not while money that came in waits for somebody, though they miss as much: it may be a part of it",
    trial(async (world) => {
      const { its: first } = await changed(world, -4_000);
      const who = await two(world);
      // The partner says that it will put that back: our books keep it.
      await correct(world, who, first.id, "keep_ours");
      changes(world, today(world), -10_000);
      await nextDay(world);
      const its = await open(world);
      expect(await kindsOf(world, who.author, its)).toEqual(ANY);
      changes(world, today(world), 4_000);
      await nextDay(world);
      const back = (await differencesOf(world)).at(-1);
      if (back === undefined || back.id === its.id) throw new Error("no return");
      expect(await kindsOf(world, who.author, its)).toEqual(OURS);
      await correct(world, who, back.id, "keep_ours");
      expect(await kindsOf(world, who.author, its)).toEqual(ANY);
    }),
  );
  it(
    "not while the statement of another day misses, or isn't compared yet: it may explain some of it",
    trial(async (world) => {
      const { its } = await changed(world, -10_000);
      const { author } = await two(world);
      expect(await kindsOf(world, author, its)).toEqual(ANY);
      const comes = holdBack(world, today(world));
      await nextDay(world);
      // The partner gave none since.
      expect(await kindsOf(world, author, its)).toEqual(ANY);
      await nextDay(world);
      expect(await kindsOf(world, author, its)).toEqual(OURS);
      comes();
      await lookIsDue(world);
      await turn(world);
      expect(await compared(world, today(world, -2))).toMatchObject({ compared: false });
      expect(await kindsOf(world, author, its)).toEqual(OURS);
      // Another account's of that day isn't it.
      const { provider } = world.partner;
      const elsewhere = { reference: "K7M2-AAAA", xof: -300, day: today(world, -2), compared: true };
      await another(world, [provider, "another_place"], elsewhere);
      expect(await kindsOf(world, author, its)).toEqual(OURS);
      await world.work();
      expect(await kindsOf(world, author, its)).toEqual(ANY);
    }),
  );
  it(
    "each of two by itself, one after the other, and our books then say what the partner holds",
    trial(async (world) => {
      const { its: first } = await changed(world, -5_000);
      changes(world, today(world), -3_000);
      await nextDay(world);
      const who = await two(world);
      await correct(world, who, first.id, "loss");
      await correct(world, who, (await open(world)).id, "partner_fee");
      expect(await journal(world, null)).toEqual(["money_out_lost 5000", "partner_fee 3000"]);
      await nextDay(world);
      await nextDay(world);
      expect(await dayAsRead(world, who.author, today(world, -1))).toEqual(["agrees", 0, 0, 0]);
    }),
  );
  it(
    "not of a refund they have as gone, that no statement has a line of: before that one is settled, nor after",
    scripted(async (world) => {
      await ensureStatements(world);
      await paid(world);
      const sale = await paid(world);
      await sale.end("buyer_cancelled");
      await world.pass(10 * MINUTE);
      expect(await world.refunds(sale.payment.debit ?? "")).toMatchObject([{ state: "confirmed", amount: 15_000 }]);
      amend(world, today(world), (lines) => lines.filter(({ kind }) => kind !== "refund"));
      const day = today(world, 1);
      changes(world, day, -15_000);
      await nextDay(world);
      await nextDay(world);
      expect(await found(world)).toEqual([
        ["refund", today(world, -2), null, false],
        ["off_statement", day, 15_000, false],
      ]);
      const [refund, off] = await differencesOf(world);
      if (refund === undefined || off === undefined) throw new Error("not two");
      const who = await two(world);
      const ours = async (when: string) => {
        expect(await kindsOf(world, who.author, off), when).toEqual(OURS);
      };
      await ours("found");
      await correct(world, who, refund.id, "keep_ours");
      await ours("the refund settled");
      // What they miss is another's: a fee of the very same sum, on its line, still open; then written off, today.
      await world.plays.charge(15_000);
      await nextDay(world);
      const fee = (await differencesOf(world)).at(-1);
      if (fee?.movement !== "fee") throw new Error("no fee");
      await ours("a fee found");
      await correct(world, who, fee.id, "partner_fee");
      await ours("the fee written off");
      // Nor is what was paid since the last statement, which doesn't have it yet.
      await paid(world);
      await ours("another payment");
      await correct(world, who, off.id, "keep_ours");
      expect(await journal(world, null)).toEqual(["partner_fee 15000"]);
      await nextDay(world);
      await nextDay(world);
      expect(await dayAsRead(world, who.author, today(world, -1))).toEqual(["agrees", 0, 0, 0]);
    }),
  );
  it.each(
    KINDS.flatMap((kind) => [
      [kind, "it's done: our books have it as gone", true, OURS] as const,
      [kind, "it never had it: the money is somebody else's", false, ANY] as const,
    ]),
  )(
    "not while the partner hasn't answered of a %s that left before, which may be it; then it says %s",
    (kind, _, done, may) =>
      scripted(async (world) => {
        const its = await lost(world, kind, false);
        changes(world, today(world, 1), -its.movement().amount);
        await nextDay(world);
        await nextDay(world);
        const off = await open(world);
        const { author } = await two(world);
        expect(await kindsOf(world, author, off)).toEqual(OURS);
        if (done) {
          // What nobody can read of it is no answer either.
          its.record(its.movement({ status: "unknown", code: "A_NEW_CODE", effectiveAt: null }));
          await world.pass(DAY);
          expect(await its.look()).toMatchObject({ said: "unknown" });
          expect(await kindsOf(world, author, off)).toEqual(OURS);
          its.record(its.movement());
        } else its.record();
        await world.pass(DAY);
        expect(await its.look()).toMatchObject({ said: done ? "confirmed" : "not_received" });
        expect(await kindsOf(world, author, off)).toEqual(may);
      })(),
  );
  it.each(
    KINDS.flatMap((kind) => [
      [kind, "it hasn't", FAILED] as const,
      [kind, "there's no trace of it any more", null] as const,
    ]),
  )("not while a %s it closed as refused may have left after all, as it says since; then %s", (kind, _, then) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(4 * DAY);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
      its.record(its.movement(PENDING));
      await world.tell(its.movement(PENDING));
      changes(world, today(world, 1), -its.movement().amount);
      await nextDay(world);
      await nextDay(world);
      const off = await open(world);
      const { author } = await two(world);
      expect(await kindsOf(world, author, off)).toEqual(OURS);
      its.record(...(then === null ? [] : [its.movement(then)]));
      await world.pass(DAY);
      expect(await kindsOf(world, author, off)).toEqual(ANY);
    })(),
  );
  it.each(KINDS)("not while a %s it confirmed may have left twice, as it says since; then it hasn't", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind, false);
      const [first, again] = [its.movement(), its.movement({ ...PENDING, providerReference: "left-again" })];
      its.record(first);
      await stated(world, first);
      expect(await its.look()).toMatchObject({ state: "confirmed", trouble: null });
      its.record(first, again);
      await world.tell(again);
      changes(world, today(world, 1), -again.amount);
      await nextDay(world);
      await nextDay(world);
      const off = await open(world);
      const { author } = await two(world);
      expect(await kindsOf(world, author, off)).toEqual(OURS);
      its.record(first, { ...again, ...FAILED });
      await world.pass(DAY);
      expect(await kindsOf(world, author, off)).toEqual(ANY);
    })(),
  );
  it.each([
    [
      "that night's",
      (world: PaymentWorld) => {
        changes(world, today(world, 1), -15_000);
      },
    ] as const,
    ["a fee's, on its line", (world: PaymentWorld) => world.plays.charge(15_000)] as const,
  ])("nor when they miss money the partner still has to put back, %s: a refund may be this one", (_, takes) =>
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 3; n += 1) await paid(world);
      const sale = await paid(world);
      const who = await two(world);
      await takes(world);
      await nextDay(world);
      await nextDay(world);
      const mistake = await open(world);
      expect(await kindsOf(world, who.author, mistake)).toEqual(ANY);
      await correct(world, who, mistake.id, "keep_ours");
      // It's that refund, or another mistake.
      await correct(world, who, (await goneAlready(world, who, sale)).id, "keep_ours");
      // A true fee is written off all the same, before that money is back and after, as large as it was too.
      await feeTaken(world, who, 700);
      changes(world, today(world, 1), 15_000);
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      await feeTaken(world, who, 15_000);
      await nextDay(world);
      expect((await dayAsRead(world, who.author, today(world, -1))).at(-1)).toBe(0);
    })(),
  );
  it.each([["the same reference", {}] as const, ["another", { providerReference: "SIM-REF-AGAIN" }] as const])(
    "nor when they miss a refund that left twice, under %s: another refund may be this one",
    (_, again) =>
      scripted(async (world) => {
        await ensureStatements(world);
        for (let n = 0; n < 3; n += 1) await paid(world);
        const [first, sale] = [await paid(world), await paid(world)];
        const who = await two(world);
        await first.end("buyer_cancelled");
        await world.pass(10 * MINUTE);
        amend(world, today(world), (lines) => [...lines, { ...lineOf(lines, "refund"), ...again }]);
        await nextDay(world);
        await nextDay(world);
        const twice = await open(world);
        expect(twice).toMatchObject({ movement: "refund", kind: "twice" });
        await correct(world, who, twice.id, "keep_ours");
        await goneAlready(world, who, sale);
      })(),
  );
  it(
    "nor when more was said of what they miss, and undone since: a refund may be this one",
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 4; n += 1) await paid(world);
      const who = await two(world);
      await world.plays.withdraw(15_000);
      let taken: readonly StatementLine[] = [];
      amend(world, today(world), (lines) => ((taken = [lineOf(lines, "withdrawal")]), [...lines]));
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      // 1 000 more leave under its reference, then come back the next day: that one ends by itself.
      const more = taken.map((line) => ({ ...twoDaysOn(line), amount: 1_000 }));
      amend(world, today(world), (lines) => [...lines, ...more]);
      amend(world, today(world, 1), (lines) => [
        ...lines,
        ...more.map((line) => ({ ...line, direction: "in" as const, effectiveAt: line.effectiveAt + 86_400_000_000n })),
      ]);
      await nextDay(world);
      expect(await open(world)).toMatchObject({ movement: "other", theirs: 16_000 });
      await nextDay(world);
      const sale = await paid(world);
      await nextDay(world);
      expect((await differencesOf(world)).map(({ settled }) => settled)).toEqual([true, true]);
      await goneAlready(world, who, sale);
    }),
  );
  it(
    "nor when it may be money that came in with no line, kept as our side, whatever else they miss since",
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 3; n += 1) await paid(world);
      const first = await paid(world);
      const who = await two(world);
      await first.end("buyer_cancelled");
      await world.pass(10 * MINUTE);
      let left: readonly StatementLine[] = [];
      amend(world, today(world), (lines) => ((left = [lineOf(lines, "refund")]), [...lines]));
      changes(world, today(world, 1), 15_000);
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      amend(world, today(world), (lines) => [...lines, ...left.map(twoDaysOn)]);
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await nextDay(world);
      const off = await open(world);
      expect(await kindsOf(world, who.author, off)).toEqual(OURS);
      // Kept too, it's what undid the first: the next one is neither.
      await correct(world, who, off.id, "keep_ours");
      await feeTaken(world, who, 15_000);
    }),
  );
  it(
    "nor when two refunds may each be this one: as much that left since stands for one alone, and more for none",
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 5; n += 1) await paid(world);
      const sales = [await paid(world), await paid(world)];
      const who = await two(world);
      for (const sale of sales) await sale.end("buyer_cancelled");
      await world.pass(10 * MINUTE);
      amend(world, today(world), (lines) => lines.filter(({ kind }) => kind !== "refund"));
      for (const [night, xof] of [45_000, 15_000, 15_000, 15_000].entries())
        changes(world, today(world, night + 1), -xof);
      for (let n = 0; n < 5; n += 1) await nextDay(world);
      const found = (await differencesOf(world)).filter(({ settled }) => !settled);
      const nights = found.filter(({ movement }) => movement === "off_statement");
      for (const { id, movement } of found) if (movement === "refund") await correct(world, who, id, "keep_ours");
      const last = nights.at(-1);
      if (nights.length !== 4 || last === undefined) throw new Error("not four");
      for (const { id } of nights.slice(0, 3)) {
        expect(await kindsOf(world, who.author, last)).toEqual(OURS);
        await correct(world, who, id, "keep_ours");
      }
      expect(await kindsOf(world, who.author, last)).toEqual(ANY);
    }),
  );
  it(
    "nor when a payment repeated on its order was taken back on no line, though the first is on none either",
    scripted(async (world) => {
      await ensureStatements(world);
      const { order, say } = await asked(world);
      const first = say();
      const second = say({ providerReference: "SIM-PAY-SECOND" });
      const back = { ...second, status: "reversed", reversedAt: world.now().epochMicroseconds } as const;
      world.record(first, back);
      for (const its of [first, back]) await world.tell(its);
      await world.pass(0);
      expect(await world.payments(order)).toHaveLength(2);
      amend(world, today(world), (lines) => [...lines, { ...lineFor(second), direction: "in" as const }]);
      await nextDay(world);
      await nextDay(world);
      const who = await two(world);
      const [none, taken] = await openTwo(world);
      expect([none.movement, taken.movement].sort()).toEqual(["payment", "taken_back"]);
      for (const { id } of [none, taken]) await correct(world, who, id, "keep_ours");
      changes(world, today(world, 1), -first.amount);
      await nextDay(world);
      await nextDay(world);
      expect(await kindsOf(world, who.author, await open(world))).toEqual(OURS);
    }),
  );
  it.each([
    ["before it left", true],
    ["while it was gone", false],
  ])("nor when it may be money written off that came back on its line: what left %s doesn't stand for it", (_, first) =>
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 5; n += 1) await paid(world);
      const who = await two(world);
      const found = async () => {
        await nextDay(world);
        await nextDay(world);
        return open(world);
      };
      const mistake = async () => {
        changes(world, today(world, 1), -15_000);
        await correct(world, who, (await found()).id, "keep_ours");
      };
      if (first) await mistake();
      await world.plays.withdraw(15_000);
      let taken: readonly StatementLine[] = [];
      amend(world, today(world), (lines) => ((taken = [lineOf(lines, "withdrawal")]), [...lines]));
      await correct(world, who, (await found()).id, "loss");
      if (!first) await mistake();
      const effectiveAt = world.now().epochMicroseconds;
      amend(world, today(world), (lines) => [
        ...lines,
        ...taken.map((line) => ({ ...line, direction: "in" as const, effectiveAt })),
      ]);
      await correct(world, who, (await found()).id, "keep_ours");
      changes(world, today(world, 1), -15_000);
      const off = await found();
      expect(await kindsOf(world, who.author, off)).toEqual(OURS);
      await correct(world, who, off.id, "keep_ours");
      await feeTaken(world, who, 15_000);
    })(),
  );
  it(
    "nor when what left since may be a later refund's: that one takes it, and the first may still be this one",
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 5; n += 1) await paid(world);
      const [first, second] = [await paid(world), await paid(world)];
      const who = await two(world);
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      const off = await goneAlready(world, who, first);
      await second.end("buyer_cancelled");
      await world.pass(10 * MINUTE);
      amend(world, today(world), (lines) => lines.filter(({ kind }) => kind !== "refund"));
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await nextDay(world);
      for (const { id, settled } of await differencesOf(world))
        if (!settled && id !== off.id) await correct(world, who, id, "keep_ours");
      expect(await kindsOf(world, who.author, off)).toEqual(OURS);
    }),
  );
  it(
    "but a refund that left that day, once it had begun, holds nothing back, and what then leaves may be it",
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 5; n += 1) await paid(world);
      const sale = await paid(world);
      const who = await two(world);
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await sale.end("buyer_cancelled");
      await world.pass(10 * MINUTE);
      amend(world, today(world), (lines) => lines.filter(({ kind }) => kind !== "refund"));
      await nextDay(world);
      await nextDay(world);
      const its = await openTwo(world);
      const refund = its.find(({ movement }) => movement === "refund");
      const off = its.find(({ movement }) => movement === "off_statement");
      if (refund === undefined || off === undefined) throw new Error("not both");
      expect(refund.shown).toBe(off.shown);
      await correct(world, who, refund.id, "keep_ours");
      expect(await kindsOf(world, who.author, off)).toEqual(ANY);
      await correct(world, who, off.id, "loss");
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await nextDay(world);
      expect(await kindsOf(world, who.author, await open(world))).toEqual(OURS);
    }),
  );
  it(
    "nor when what stood for a refund turns out to be a payout of ours: the refund may be this one again",
    scripted(async (world) => {
      const its = await lost(world, "payout", false);
      for (let n = 0; n < 3; n += 1) await paid(world);
      const sale = await paid(world);
      const who = await two(world);
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      await sale.end("buyer_cancelled");
      await world.pass(10 * MINUTE);
      const line = { ...lineFor(its.movement()), reference: null };
      amend(world, today(world), (lines) => [...lines.filter(({ kind }) => kind !== "refund"), line]);
      await nextDay(world);
      await nextDay(world);
      for (const { id } of await openTwo(world)) await correct(world, who, id, "keep_ours");
      its.record(its.movement());
      await world.tell(its.movement());
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await nextDay(world);
      const off = await open(world);
      expect(await its.look()).toMatchObject({ state: "confirmed" });
      expect(await kindsOf(world, who.author, off)).toEqual(OURS);
      await correct(world, who, off.id, "keep_ours");
      await feeTaken(world, who, 15_000);
    }),
  );
  it(
    "but each thing that left stands for the first it may be, and then none of them holds as much back",
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 5; n += 1) await paid(world);
      const sale = await paid(world);
      const who = await two(world);
      const settle = async () => {
        await nextDay(world);
        await nextDay(world);
        await correct(world, who, (await open(world)).id, "keep_ours");
      };
      // Money in with no line, then as much out on a line that's nothing of ours: the one undid the other.
      changes(world, today(world, 1), 15_000);
      await settle();
      await world.plays.withdraw(15_000);
      await settle();
      // Then a refund on no line, and as much out with none.
      await correct(world, who, (await goneAlready(world, who, sale)).id, "keep_ours");
      await feeTaken(world, who, 15_000);
    }),
  );
  it.each([
    ["the one that left twice", "twice"],
    ["the one on no line", "ours_only"],
  ])("nor when the last of two refunds is settled while a loss is approved: %s", (_, last) =>
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 3; n += 1) await paid(world);
      const sale = await paid(world);
      await sale.end("buyer_cancelled");
      await world.pass(10 * MINUTE);
      let left: readonly StatementLine[] = [];
      amend(world, today(world), (lines) => ((left = [lineOf(lines, "refund")]), [...lines]));
      // Another refund left the same day, and 5 000, as much as it, is missing the day after.
      const sent = await lost(world, "refund", false);
      const who = await two(world);
      changes(world, today(world, 1), -5_000);
      await nextDay(world);
      await nextDay(world);
      sent.record(sent.movement());
      await world.tell(sent.movement());
      await world.pass(0);
      const off = await open(world);
      await attachAnswer(world, who.author, off.id);
      const loss = await proposed(world, who.author, off.id, "loss");
      // The first left twice, which our books miss, and the other is on no line: this money may be its own.
      amend(world, today(world), (lines) => [...lines, ...left.map(twoDaysOn)]);
      await nextDay(world);
      await nextDay(world);
      const refunds = (await differencesOf(world)).filter(({ movement }) => movement === "refund");
      const its = refunds.find(({ kind }) => kind === last);
      const other = refunds.find(({ kind }) => kind !== last);
      if (its === undefined || other === undefined) throw new Error("not both");
      await correct(world, who, other.id, "keep_ours");
      await attachAnswer(world, who.author, its.id);
      const keeps = await proposed(world, who.author, its.id, "keep_ours");
      let status = 0;
      // Our books' days are what the first question reads: the loss waits there while the other is settled.
      await inTurn(
        world,
        (tx) => tx`LOCK TABLE app.account_day IN ACCESS EXCLUSIVE MODE`,
        [async () => void ({ statusCode: status } = await deciding(world, who.approver, loss["id"], "approve"))],
        async () => {
          await decided(world, who.approver, keeps["id"], "approve");
        },
      );
      expect(status).toBe(409);
      expect(await journal(world, null)).toEqual([]);
    })(),
  );
  it.each(KINDS)(
    "but a line that was nothing here, kept as our side, holds nothing back once it's a %s of ours",
    (kind) =>
      scripted(async (world) => {
        const its = await lost(world, kind, false);
        for (let n = 0; n < 2; n += 1) await paid(world);
        const who = await two(world);
        const line = { ...lineFor(its.movement()), reference: null };
        amend(world, today(world), (lines) => [...lines, line]);
        await nextDay(world);
        await nextDay(world);
        await correct(world, who, (await open(world)).id, "keep_ours");
        its.record(its.movement());
        await world.tell(its.movement());
        await world.pass(DAY);
        expect(await its.look()).toMatchObject({ state: "confirmed" });
        await feeTaken(world, who, 700);
      })(),
  );
  it(
    "but a payment on no line, then taken back on none, holds nothing back: neither side has any of it",
    trial(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 3; n += 1) await paid(world);
      const sale = await paid(world);
      const who = await two(world);
      const [{ theirs }] = await world.sql<[{ theirs: string }]>`
        SELECT provider_reference AS theirs FROM app.debit WHERE id = ${sale.payment.debit}`;
      await world.plays.misstate(theirs, "collection", null);
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      await world.plays.takeBack(theirs);
      await world.plays.misstate(theirs, "reversal", null);
      await world.pass(HOUR);
      await nextDay(world);
      await nextDay(world);
      const back = await open(world);
      expect(back).toMatchObject({ movement: "taken_back", kind: "ours_only" });
      await correct(world, who, back.id, "keep_ours");
      await feeTaken(world, who, 15_000);
    }),
  );
  it(
    "nor when it's more than money that came in with no line, kept as our side: it may hide that very money",
    trial(async (world) => {
      const who = await two(world);
      for (let n = 0; n < 3; n += 1) await paid(world);
      for (const xof of [-15_000, 700]) {
        changes(world, today(world, 1), xof);
        await nextDay(world);
        await nextDay(world);
        await correct(world, who, (await open(world)).id, "keep_ours");
      }
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await nextDay(world);
      expect(await kindsOf(world, who.author, await open(world))).toEqual(OURS);
    }),
  );
  it(
    "but a refund on no line, kept as our side, doesn't hold back a fee smaller than it that they miss",
    scripted(async (world) => {
      await ensureStatements(world);
      for (let n = 0; n < 3; n += 1) await paid(world);
      const sale = await paid(world);
      const who = await two(world);
      changes(world, today(world, 1), -15_000);
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      await sale.end("buyer_cancelled");
      await world.pass(10 * MINUTE);
      amend(world, today(world), (lines) => lines.filter(({ kind }) => kind !== "refund"));
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      await feeTaken(world, who, 700);
    }),
  );
  it("but what was kept of the first day holds nothing back once an earlier one is the first", async () => {
    const hears = { messages: false, answers: true };
    await trial(async (world) => {
      await ensureStatements(world);
      await world.plays.debitUnasked("mer_another", 4_000);
      await world.plays.charge(5_000);
      await nextDay(world);
      await world.start(await world.order());
      await nextDay(world);
      const who = await two(world);
      await correct(world, who, (await offStatement(world)).id, "keep_ours");
      // The debit of the day before is told of: the account began that day, and what was kept of the next one is nothing.
      hears.messages = true;
      await world.pass(MINUTE);
      await nextDay(world);
      await lookNow(world);
      await nextDay(world);
      for (const { id, movement } of await openTwo(world))
        if (movement === "fee") await correct(world, who, id, "partner_fee");
        else {
          const version = Number((await readDifference(world, who.author, id))["version"]);
          const path = `/v1/studio/differences/${id}/returns`;
          const back = send(
            world,
            who.author,
            path,
            { reason: "Personne ne le connaît." },
            { version, key: randomUUID() },
          );
          readAs("giveBackStudioDifference", await back);
        }
      await world.pass(DAY);
      await feeTaken(world, who, 700);
    }, hears)();
  });
  it(
    "not when its statement puts right what they had and it lacked: a payment's line that comes late",
    scripted(async (world) => {
      await ensureStatements(world);
      await paid(world);
      await paid(world);
      let late: readonly StatementLine[] = [];
      amend(world, today(world), (lines) => ((late = lines.slice(1)), lines.slice(0, 1)));
      await nextDay(world);
      await nextDay(world);
      const who = await two(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      const twoDays = 2n * 86_400_000_000n;
      amend(world, today(world), (lines) => [
        ...lines,
        ...late.map((line) => ({ ...line, effectiveAt: line.effectiveAt + twoDays })),
      ]);
      changes(world, today(world, 1), -700);
      await nextDay(world);
      await nextDay(world);
      expect(late).toHaveLength(1);
      expect(await kindsOf(world, who.author, await open(world))).toEqual(ANY);
    }),
  );
  it(
    "what they had and it lacked counts once, as two people last said, and never another account's",
    scripted(async (world) => {
      await ensureStatements(world);
      const { provider } = world.partner;
      const who = await two(world);
      const others = { reference: "AAAA-2345", xof: -10_000, compared: true };
      await correct(world, who, (await another(world, [provider, "another_place"], others)).id, "keep_ours");
      await paid(world);
      await paid(world);
      // One of two payments on no line, then on one that lacks 1 000 of it: our side is kept both times.
      let late: readonly StatementLine[] = [];
      amend(world, today(world), (lines) => ((late = lines.slice(1)), lines.slice(0, 1)));
      await nextDay(world);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      const twoDays = 2n * 86_400_000_000n;
      amend(world, today(world), (lines) => [
        ...lines,
        ...late.map((line) => ({ ...line, amount: line.amount - 1_000, effectiveAt: line.effectiveAt + twoDays })),
      ]);
      await nextDay(world);
      await correct(world, who, (await open(world)).id, "keep_ours");
      changes(world, today(world), -700);
      await nextDay(world);
      const fee = await open(world);
      expect(fee).toMatchObject({ movement: "off_statement", theirs: 700 });
      expect(await kindsOf(world, who.author, fee)).toEqual(ANY);
    }),
  );
  it.each(KINDS)(
    "nor does it wait for a %s that waits for it, by way of a refund with no line: that one first",
    (kind) =>
      scripted(async (world) => {
        const day = today(world);
        const sending = async () => {
          if (kind === "payout") {
            const its = await payoutLost(world, [12_000]);
            return { debit: its.sale.payment.debit ?? "", ends: its.look };
          }
          await ensureStatements(world);
          const sale = await paid(world);
          await paid(world);
          await sale.price(12_000);
          await world.pass(HOUR);
          world.recordRefund();
          await sale.end("not_supplied");
          await world.pass(MINUTE);
          const debit = sale.payment.debit ?? "";
          return { debit, ends: async () => (await world.refunds(debit)).find(({ amount }) => amount === 12_000) };
        };
        const { debit, ends } = await sending();
        expect((await world.refunds(debit))[0]).toMatchObject({ state: "confirmed", amount: 3_000 });
        expect(await ends()).toMatchObject({ state: "submitted", amount: 12_000 });
        amend(world, day, (lines) => lines.filter((line) => line.kind !== "refund"));
        changes(world, today(world, 1), -700);
        changes(world, today(world, 2), -3_000);
        for (let n = 0; n < 5; n += 1) await nextDay(world);
        const [refund, fee, sent] = await differencesOf(world);
        if (refund === undefined || fee === undefined || sent === undefined) throw new Error("not three");
        const who = await two(world);
        expect(await kindsOf(world, who.author, fee)).toEqual(OURS);
        await correct(world, who, sent.id, "keep_ours");
        await correct(world, who, refund.id, "keep_ours");
        expect(await kindsOf(world, who.author, fee)).toEqual(ANY);
        await correct(world, who, fee.id, "partner_fee");
        await world.pass(4 * DAY);
        expect(await ends()).toMatchObject(CLOSED[kind]);
      })(),
  );
  it(
    "but a sale's own waits for its refund when the partner has too little of it, which holds nothing written off back",
    scripted(async (world) => {
      await ensureStatements(world);
      const sale = await paid(world);
      await paid(world);
      await sale.price(12_000);
      await world.pass(HOUR);
      world.recordRefund();
      await sale.end("not_supplied");
      await world.pass(MINUTE);
      const [, second] = await world.refunds(sale.payment.debit ?? "");
      amend(world, today(world), (lines) => [
        ...lines,
        { ...lineOf(lines, "refund"), providerReference: "SIM-REF-AGAIN" },
      ]);
      changes(world, today(world, 1), -700);
      for (let n = 0; n < 4; n += 1) await nextDay(world);
      const [again, fee] = await differencesOf(world);
      if (again === undefined || fee === undefined) throw new Error("not two");
      const who = await two(world);
      expect(await readDifference(world, who.author, again.id)).toMatchObject({
        ...{ movement: "refund", options: [] },
        options_wait_for: { kind: "refund", id: second?.id },
      });
      await correct(world, who, fee.id, "partner_fee");
      await world.pass(4 * DAY);
      expect((await world.refunds(sale.payment.debit ?? ""))[1]).toMatchObject(CLOSED.refund);
      // Its refund has its answer: what's still owed to its buyer is another's to pay.
      expect(await kindsOf(world, who.author, again)).toEqual(OURS);
    }),
  );
  it.each(KINDS)("nor while a %s it has no trace of is spoken of again, until its record had the time", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      changes(world, today(world, 1), -its.movement().amount);
      await nextDay(world);
      await nextDay(world);
      const off = await open(world);
      const { author } = await two(world);
      expect(await kindsOf(world, author, off)).toEqual(ANY);
      await world.tell(its.movement(PENDING));
      await world.pass(0);
      world.clock.advance(MINUTE / 3);
      await pressed(world, kind, its.id);
      expect(await kindsOf(world, author, off)).toEqual(OURS);
      await world.pass(HOUR);
      expect(await kindsOf(world, author, off)).toEqual(ANY);
    })(),
  );
  it.each(
    KINDS.flatMap((kind) => [
      [kind, "refused", [FAILED], CLOSED[kind]] as const,
      [kind, "never had, and closed by then", [], CLOSED[kind]] as const,
      [kind, "had under way, and has no trace of since", [PENDING, null], { trouble: "mismatch" }] as const,
      [kind, "had under way, then turned down", [PENDING, "declined"], { trouble: "mismatch" }] as const,
    ]),
  )("nor does one wait for a %s that the partner %s: no more is to come of it", (kind, _, words, reads) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      for (const word of words) {
        if (word === "declined") world.script[kind] = { movements: [], declined: "REFUSED", raw: "a test's answer" };
        else its.record(...(word === null ? [] : [its.movement(word)]));
        await world.pass(HOUR);
      }
      if (words.length === 0) await world.pass(4 * DAY);
      expect(await its.look()).toMatchObject(reads);
      changes(world, today(world, 1), -its.movement().amount);
      await nextDay(world);
      await nextDay(world);
      const off = await open(world);
      const who = await two(world);
      expect(await kindsOf(world, who.author, off)).toEqual(ANY);
      // What it keeps from being closed doesn't keep it open: once it's settled, that one ends too.
      expect(await its.look()).toMatchObject(reads);
      await correct(world, who, off.id, "loss");
      await world.pass(4 * DAY);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it.each(
    KINDS.flatMap((kind) => [
      [kind, "money that came in", 1, 1, IN] as const,
      [kind, "what the day it first left on began without", 0, -1, ANY] as const,
    ]),
  )("nor does one wait for a %s when it can't be its: %s", (kind, _, day, way, may) =>
    scripted(async (world) => {
      const its = await lost(world, kind, false);
      changes(world, today(world, day), way * its.movement().amount);
      await nextDay(world);
      await nextDay(world);
      const { author } = await two(world);
      expect(await kindsOf(world, author, await offStatement(world))).toEqual(may);
    })(),
  );
  it.each(KINDS)("nor for a %s whose answer came, though of another sum: that one is to settle by itself", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind, false);
      const { amount } = its.movement();
      changes(world, today(world, 1), -amount);
      its.record(its.movement({ amount: amount - 100 }));
      await nextDay(world);
      await nextDay(world);
      expect(await its.look()).toMatchObject({ trouble: "mismatch" });
      // What it says of its own explains it.
      expect(await kindsOf(world, await someone(world, "finance"), await offStatement(world))).toEqual(OURS);
    })(),
  );
  it.each(KINDS)("nor for a %s whose answer came for another sum, when as much is missing past it", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind, false);
      const less = its.movement({ amount: its.movement().amount - 100 });
      its.record(less);
      await stated(world, less);
      expect(await its.look()).toMatchObject({ trouble: "mismatch", asks: false });
      changes(world, today(world), -700);
      await nextDay(world);
      expect(await kindsOf(world, await someone(world, "finance"), await offStatement(world))).toEqual(ANY);
    })(),
  );
  it.each([
    ["one that left and has no answer yet", (world: PaymentWorld) => lost(world, "refund", false)] as const,
    [
      "a refund on no line, kept as our side",
      async (world: PaymentWorld) => {
        await ensureStatements(world);
        const sale = await paid(world);
        await sale.end("buyer_cancelled");
        await world.pass(10 * MINUTE);
        amend(world, today(world), (lines) => lines.filter(({ kind }) => kind !== "refund"));
      },
    ] as const,
  ])("nor for what's another account's: %s", (_, first) =>
    scripted(async (world) => {
      await first(world);
      await nextDay(world);
      await nextDay(world);
      const { provider, environment } = world.partner;
      const who = await two(world);
      for (const { id } of await differencesOf(world)) await correct(world, who, id, "keep_ours");
      for (const [index, account] of [
        ["another_partner", environment],
        [provider, "another_place"],
      ].entries()) {
        const its = { reference: `AAAA-${String(index + 2)}234`, xof: -15_000, compared: true };
        const { id } = await another(world, account, its);
        // That account's day before, which ended with nothing, and its books, which moved nothing.
        await world.sql`
          INSERT INTO app.partner_statement (id, provider, environment, simulated, day, opening_xof, closing_xof, lines,
                                             raw, digest, received_at)
          SELECT s.id || '_before', s.provider, s.environment, s.simulated, s.day - 1, 0, 0, 0, s.raw, s.digest, s.received_at
          FROM app.partner_statement s JOIN app.difference f ON f.statement_id = s.id WHERE f.id = ${id}`;
        await world.sql`
          INSERT INTO app.account_day (provider, environment, day, opening_xof, in_xof, out_xof, corrections_xof,
                                       closing_xof, closed_at)
          SELECT f.provider, f.environment, f.day, 0, 0, 0, 0, 0, f.opened_at + interval '1 day'
          FROM app.difference f WHERE f.id = ${id}`;
        expect(await kindsOf(world, who.author, { id })).toEqual(ANY);
      }
    })(),
  );
});

describe("two people settle it (FQ127; T40, T43)", () => {
  it(
    "a fee the partner kept, or a loss: posted once, outside any payment, and the two sides begin the next days alike",
    trial(async (world) => {
      await ensureStatements(world);
      await paid(world);
      await nextDay(world);
      const who = await two(world);
      const settled = [];
      for (const [kind, xof] of [
        ["partner_fee", 400],
        ["loss", 2_000],
      ] as const) {
        const day = today(world);
        changes(world, day, -xof);
        await nextDay(world);
        const its = await open(world);
        const read = await readDifference(world, who.author, its.id);
        expect(offered(read)).toEqual({
          keep_ours: { ...NOTHING, amount_xof: 0, frees: [], needs_proof: true },
          partner_fee: { ...NOTHING, amount_xof: xof, frees: [], needs_proof: true },
          loss: { ...NOTHING, amount_xof: xof, lost_xof: xof, frees: [], needs_proof: true },
        });
        // No line says what it was: the partner's written answer does.
        expect(await refusal(proposing(world, who.author, its.id, kind, read["version"]))).toEqual([
          409,
          "STATE_CONFLICT",
        ]);
        await correct(world, who, its.id, kind);
        expect(await settledBy(world, its)).toBe("correction");
        settled.push(["off_statement", day, xof, true]);
        // The day it was approved ends with the two alike again, and so does the next.
        await nextDay(world);
        const approved = today(world, -1);
        expect(await dayAsRead(world, who.author, approved)).toEqual(["agrees", 0, -xof, 0]);
        await nextDay(world);
        expect(await dayAsRead(world, who.author, today(world, -1))).toEqual(["agrees", 0, 0, 0]);
        expect(await found(world)).toEqual(settled);
      }
      expect(await journal(world, null)).toEqual(["partner_fee 400", "money_out_lost 2000"]);
    }),
  );
  it(
    "what was written off comes back: that's money in, and another difference",
    trial(async (world) => {
      const { day, its } = await changed(world, -10_000);
      await correct(world, await two(world), its.id, "loss");
      const back = today(world);
      changes(world, back, 10_000);
      await nextDay(world);
      expect(await found(world)).toEqual([
        ["off_statement", day, 10_000, true],
        ["off_statement", back, 10_000, false],
      ]);
      const read = await readDifference(world, await someone(world, "finance"), (await open(world)).id);
      expect(read).toMatchObject({ gap_xof: 10_000, partner: { direction: "in" } });
      expect(Object.keys(offered(read))).toEqual(IN);
    }),
  );
  it.each([
    ["left", -10_000],
    ["came in", 10_000],
  ])(
    "our side is right, on the partner's written answer, of money that %s: what goes back is another, never a loss",
    (_, xof) =>
      trial(async (world) => {
        const { day, its } = await changed(world, xof);
        const who = await two(world);
        const { version } = await readDifference(world, who.author, its.id);
        expect(await refusal(proposing(world, who.author, its.id, "keep_ours", version))).toEqual([
          409,
          "STATE_CONFLICT",
        ]);
        await correct(world, who, its.id, "keep_ours");
        expect(await journal(world, null)).toEqual([]);
        await nextDay(world);
        // Our books don't have it, so the two begin each day apart, and nothing more is found of it.
        expect(await dayAsRead(world, who.author, day)).toEqual(["settled", 0, xof, xof]);
        expect(await dayAsRead(world, who.author, today(world, -1))).toEqual(["agrees", 0, xof, xof]);
        const back = today(world);
        changes(world, back, -xof);
        await nextDay(world);
        expect(await dayAsRead(world, who.author, back)).toEqual(["differs", 1, 0, 0]);
        expect(await found(world)).toEqual([
          ["off_statement", day, 10_000, true],
          ["off_statement", back, 10_000, false],
        ]);
        // Money that comes in may be the partner's, which puts it back, or Mon Bro's own: its proof says which.
        expect(await kindsOf(world, who.author, await open(world))).toEqual(xof < 0 ? IN : OURS);
      })(),
  );
  it.each(["the approval", "the comparison"])(
    "a loss approved when the statement that puts the money back is here and not compared yet, %s first: none is",
    (first) =>
      trial(async (world) => {
        const { its } = await changed(world, -10_000);
        const { author, approver } = await two(world);
        await attachAnswer(world, author, its.id);
        const waiting = await proposed(world, author, its.id, "loss");
        const back = today(world);
        changes(world, back, 10_000);
        const comes = holdBack(world, back);
        await nextDay(world);
        comes();
        await lookIsDue(world);
        await turn(world);
        let said: unknown;
        const approving = async () => {
          said = await refusal(deciding(world, approver, waiting["id"], "approve"));
        };
        const comparing = () => turn(world);
        await inTurn(
          world,
          accountHeld(world),
          first === "the approval" ? [approving, comparing] : [comparing, approving],
        );
        await world.work();
        // Our day is closed, then compared: an approval that waited for the first still comes before the second.
        expect(said).toEqual([409, "PREVIEW_STALE"]);
        expect(await journal(world, null)).toEqual([]);
        expect(await found(world)).toEqual([
          ["off_statement", its.shown, 10_000, false],
          ["off_statement", back, 10_000, false],
        ]);
      })(),
  );
});
