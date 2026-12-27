// Money that comes in or leaves the account at the partner with no line on any statement (spec §16; S12; F13; T9, T24,
// T34, T40, T42, T43; FQ127; ADR-077; docs/plans/stage-4-off-statement.md): a day that begins with another sum than the
// one before ended with is a difference like the others, until the same sum goes the other way, or two people settle it.
// services/api/src/money/partner-account.test.ts has which of several still stand, and ./never-had-statements.test.ts
// what it keeps from leaving again. After each test our books add up, and they're the partner's too, payment by payment.
import { accountLock, ensureStatements } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { answered, people, refusal, someone, type Json } from "./asks.ts";
import {
  correct,
  deciding,
  journal,
  NOTHING,
  offered,
  proposed,
  proposing,
  readDifference,
  two,
} from "./correction-world.ts";
import { removeOrders } from "./orders.ts";
import { inTurn, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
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
/** The account's own lock, as a comparison and a correction take it. */
const accountHeld = (world: PaymentWorld) => (tx: TransactionSql) => accountLock(tx, world.partner);
/** How one was settled. */
const settledBy = async (world: PaymentWorld, { id }: SeenDifference) =>
  (await world.sql<{ by: string | null }[]>`SELECT settled_by AS by FROM app.difference WHERE id = ${id}`)[0]?.by;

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
      for (const about of ["ours", "payment", "refund", "payout", "give_back_xof", "options_wait_for"])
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
    "money that came in is one too, that nobody paid: only our side may stand",
    trial(async (world) => {
      const { day, its } = await changed(world, 2_500);
      expect(its).toMatchObject({ movement: "off_statement", kind: "partner_only", theirs: 2_500, shown: day });
      const read = await readDifference(world, await someone(world, "finance"), its.id);
      expect(read).toMatchObject({ gap_xof: 2_500, partner: { direction: "in" }, blocks: [] });
      expect(read).not.toHaveProperty("give_back_xof");
      expect(Object.keys(offered(read))).toEqual(["keep_ours"]);
    }),
  );
  it(
    "the first one with nothing: what was there before Mon Bro's first payment is found that day",
    trial(async (world) => {
      const first = today(world);
      await ensureStatements(world);
      changes(world, first, 100_000);
      await paid(world);
      await nextDay(world);
      expect(await found(world)).toEqual([["off_statement", first, 100_000, false]]);
      // The day after begins where it ended, on both sides.
      await nextDay(world);
      expect(await found(world)).toHaveLength(1);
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

describe("the same sum the other way ends it, and no other (T34)", () => {
  it(
    "what the partner took and puts back, to the franc, are one mistake: both sides say the same again",
    trial(async (world) => {
      const { day, its } = await changed(world, -10_000);
      changes(world, today(world), 10_000);
      await nextDay(world);
      expect(await found(world)).toEqual([["off_statement", day, 10_000, true]]);
      expect(await settledBy(world, its)).toBe("partner");
      expect(await differenceSteps(world, its.id)).toEqual(["found", "settled"]);
      const finance = await someone(world, "finance");
      expect(await dayAsRead(world, finance, day)).toEqual(["settled", 0, -10_000, -10_000]);
      expect(await dayAsRead(world, finance, today(world, -1))).toEqual(["agrees", 0, 0, 0]);
      // It leaves again: that's another.
      const again = today(world);
      changes(world, again, -10_000);
      await nextDay(world);
      expect(await found(world)).toEqual([
        ["off_statement", day, 10_000, true],
        ["off_statement", again, 10_000, false],
      ]);
    }),
  );
  it(
    "found together, when their statements come at once: nothing's left to settle, and each day says what it began with",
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
      expect(await beganWith(world, second)).toBeUndefined();
      comes();
      await lookNow(world);
      expect(await found(world)).toEqual([]);
      const finance = await someone(world, "finance");
      expect(await dayAsRead(world, finance, first)).toEqual(["agrees", 0, -10_000, -10_000]);
      expect(await dayAsRead(world, finance, second)).toEqual(["agrees", 0, 0, 0]);
      expect([await beganWith(world, first), await beganWith(world, second)]).toEqual([-10_000, 10_000]);
    }),
  );
  it(
    "another sum doesn't: a person looks at both",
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
  it(
    "what someone had proposed about it lapses",
    trial(async (world) => {
      const { its } = await changed(world, -10_000);
      const { author, approver } = await two(world);
      const waiting = await proposed(world, author, its.id, "loss");
      changes(world, today(world), 10_000);
      await nextDay(world);
      expect(await readDifference(world, author, its.id)).toMatchObject({
        ...{ state: "settled", settled_by: "partner", corrections: [{ id: waiting["id"], state: "outdated" }] },
      });
      expect(await differenceSteps(world, its.id)).toEqual([
        ...["found", "proposed by an operator", "outdated", "settled"],
      ]);
      expect(await refusal(deciding(world, approver, waiting["id"], "approve", 2))).toEqual([409, "PREVIEW_STALE"]);
      expect(await journal(world, null)).toEqual([]);
    }),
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
          partner_fee: { ...NOTHING, amount_xof: xof, frees: [], needs_proof: false },
          loss: { ...NOTHING, amount_xof: xof, lost_xof: xof, frees: [], needs_proof: false },
        });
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
    }),
  );
  it.each([
    ["left", -10_000],
    ["came in", 10_000],
  ])(
    "our side is right, on the partner's written answer, of money that %s: then it goes back, and nothing opens",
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
        changes(world, today(world), -xof);
        await nextDay(world);
        expect(await dayAsRead(world, who.author, today(world, -1))).toEqual(["agrees", 0, 0, 0]);
        expect(await found(world)).toEqual([["off_statement", day, 10_000, true]]);
        // The next one like it is another.
        const again = today(world);
        changes(world, again, xof);
        await nextDay(world);
        expect(await found(world)).toEqual([
          ["off_statement", day, 10_000, true],
          ["off_statement", again, 10_000, false],
        ]);
      })(),
  );
  it.each(["the approval", "the comparison"])(
    "a loss approved when the statement that puts the money back is here and not compared yet, %s first: none is",
    (first) =>
      trial(async (world) => {
        const { its } = await changed(world, -10_000);
        const { author, approver } = await two(world);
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
        expect(await found(world)).toEqual([["off_statement", its.shown, 10_000, true]]);
        expect(await settledBy(world, its)).toBe("partner");
      })(),
  );
});
