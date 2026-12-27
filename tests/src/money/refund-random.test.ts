// Refunds with a partner that is honest and slow, in any order (T34, T39, T41, T56; F12, F16; docs/plans/stage-4-refunds.md
// sections 4 and 6). The partner here holds the truth: one movement at most for each instruction, which settles once, as
// done or as failed. An instruction may never arrive or be turned down, an answer may be lost, its messages are late,
// repeated and out of order, its record is up to a hundred seconds behind, and it's silent or unreadable for a while; its
// statement of each day has what left on it.
// Finance asks about refunds and makes them again whenever it's allowed to. After each step, no sum owed is on its way
// or given back twice; in the end, each was given back once.
//
// The second partner also goes back on its word, a refund it had failed going after all, and takes payments back. It
// may then give a sum twice, whoever asks. What holds is that nothing leaves once it told us of money that may have,
// and that whatever it did is in our books or before a person.
//
// Each run is drawn from its number, so one that fails is played again by it: `REFUND_RUNS=17-17`.
import { randomUUID } from "node:crypto";
import { ensureStatements, PartnerUnreachable, PartnerUnreadable, type Movement } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { ask, people, someone } from "./asks.ts";
import { statesDaily } from "./correction-world.ts";
import { drawn, type Draw } from "./drawn.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, paid, SECOND, trialOn, type PaymentWorld, type SeenRefund } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
// A statement has everything its partner did, and each run starts its clock again: the next one finds nothing of another's.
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

const [FROM = 1, TO = 40] = (process.env["REFUND_RUNS"] ?? "1-40").split("-").map(Number);
const LAG = 100 * SECOND;

/** What the partner holds of an instruction, as it was after each change. */
type Held = { readonly at: bigint; readonly movement: Movement }[];

function aPartner(world: PaymentWorld, debit: string, { upTo, chance, one }: Draw, turns: boolean) {
  /** By our references. */
  const held = new Map<string, Held>();
  const asked = new Map<string, unknown>();
  /** How many times each instruction left. */
  const sent = new Map<string, number>();
  const messages: { readonly at: bigint; readonly ours: string; readonly says: Movement | null }[] = [];
  /** How many changes of each instruction's movement a message we took told of. */
  const heard = new Map<string, number>();
  /** What it last told us of each, by a message or an answer. */
  const told = new Map<string, Movement["status"]>();
  let mood: "answers" | "silent" | "unreadable" = "answers";
  /** In the end, nothing is lost, turned down or failed. */
  let kind = false;
  const now = () => world.now().epochMicroseconds;
  const truth = (ours: string) => held.get(ours)?.at(-1)?.movement;

  function becomes(ours: string, movement: Movement) {
    held.set(ours, [...(held.get(ours) ?? []), { at: now(), movement }]);
    for (let copies = chance(0.3) ? 2 : 1; copies > 0; copies -= 1)
      messages.push({
        at: now() + BigInt(upTo(10 * MINUTE)) * 1000n,
        ours,
        says: one([movement, movement, null, { ...movement, reference: null }]),
      });
  }
  function settles() {
    for (const ours of held.keys()) {
      const movement = truth(ours);
      if (turns && !kind && movement?.status === "failed" && chance(0.3)) {
        const done = chance(0.6);
        becomes(ours, { ...movement, status: done ? "confirmed" : "pending", effectiveAt: done ? now() : null });
        continue;
      }
      if (movement?.status !== "pending" || (!kind && chance(0.3))) continue;
      const done = kind || chance(0.5);
      becomes(ours, { ...movement, status: done ? "confirmed" : "failed", effectiveAt: done ? now() : null });
    }
  }
  const answer = (ours: string, lag: number) => {
    if (mood === "silent") throw new PartnerUnreachable("a silence");
    if (mood === "unreadable") throw new PartnerUnreadable("a question", "<html>");
    const then = now() - BigInt(lag) * 1000n;
    const movement = held.get(ours)?.findLast(({ at }) => at <= then)?.movement;
    if (movement !== undefined) told.set(ours, movement.status);
    return Promise.resolve({ movements: movement === undefined ? [] : [movement], declined: null, raw: "the record" });
  };
  world.partner.requestRefund = async (instruction) => {
    const { reference, amount, merchant } = instruction;
    // The same instruction each time (T41).
    expect(asked.get(reference) ?? instruction).toEqual(instruction);
    asked.set(reference, instruction);
    // Once, and once more when it never had it.
    const times = (sent.get(reference) ?? 0) + 1;
    sent.set(reference, times);
    expect([reference, times]).toEqual([reference, Math.min(times, 2)]);
    const isHeld = held.has(reference);
    // The money leaves now: for this sum, nothing it told us of may have.
    if (!isHeld)
      for (const other of (await owed()).find((chain) => chain.some((its) => its.reference === reference)) ?? [])
        if (other.reference !== reference)
          expect([other.reference, told.get(other.reference) ?? "failed"]).toEqual([other.reference, "failed"]);
    if (!isHeld && !kind && chance(0.15)) return { movements: [], declined: "NOT_ACCEPTED", raw: "turned down" };
    // It may never arrive, and its answer may be lost.
    if (!isHeld && (kind || chance(0.85))) {
      const at = chance(0.7) ? ({ status: "pending", effectiveAt: null } as const) : {};
      const providerReference = `T-${reference}`;
      becomes(reference, world.refundMovement({ reference, amount }, merchant ?? "", { providerReference, ...at }));
    }
    if (!kind && chance(0.3)) throw new PartnerUnreachable("a lost answer");
    return answer(reference, 0);
  };
  world.partner.lookupRefund = (reference) => answer(reference, kind ? 0 : upTo(LAG));
  statesDaily(world, () => [...held.keys()].flatMap((ours) => truth(ours) ?? []));

  /** Each sum owed, with the refunds made for it, the last one last. */
  async function owed(): Promise<SeenRefund[][]> {
    const refunds = await world.refunds(debit);
    const chain = (last: SeenRefund): SeenRefund[] => {
      const before = refunds.find(({ id }) => id === last.replaces);
      return before === undefined ? [last] : [...chain(before), last];
    };
    return refunds.filter(({ id }) => refunds.every(({ replaces }) => replaces !== id)).map(chain);
  }
  async function check() {
    for (const chain of await owed()) {
      const moves = chain.filter(({ reference }) => (truth(reference)?.status ?? "failed") !== "failed");
      if (!turns) expect(moves.length, "one sum owed, on its way or given back twice").toBeLessThanOrEqual(1);
      for (const { reference, state, trouble, asks } of chain) {
        // What a message told of is here, or something will ask.
        if (heard.get(reference) !== held.get(reference)?.length || asks) continue;
        if (state === "submitted" || (state === "exception" && trouble !== "refused")) continue;
        // One that ended, and that it says otherwise of, is before a person.
        if (turns && trouble === "mismatch") continue;
        expect([reference, state === "confirmed"]).toEqual([reference, truth(reference)?.status === "confirmed"]);
      }
    }
  }

  /** Lets time go by, each of its messages at its moment, whoever comes first. */
  async function goes(ms: number) {
    const until = now() + BigInt(ms) * 1000n;
    for (;;) {
      messages.sort((a, b) => Number(a.at - b.at));
      const next = messages[0];
      if (next === undefined || next.at > until) break;
      messages.shift();
      await world.pass(Math.max(0, Number((next.at - now()) / 1000n)));
      const { ours, says } = next;
      // In progress, said after it failed, is an older word that arrives late (F04).
      if (says !== null && !(says.status === "pending" && told.get(ours) === "failed")) told.set(ours, says.status);
      await (says === null ? world.hint({ reference: ours }, "refund") : world.tell(says));
      await world.work();
      const changes = held.get(ours) ?? [];
      const change =
        says === null ? changes.length : changes.findIndex((was) => was.movement.status === says.status) + 1;
      if (says?.reference !== null) heard.set(ours, Math.max(heard.get(ours) ?? 0, change));
      await check();
    }
    await world.pass(Math.max(0, Number((until - now()) / 1000n)));
    await check();
  }
  return {
    goes,
    settles,
    owed,
    truth,
    be: (next: typeof mood) => (mood = next),
    beKind() {
      mood = "answers";
      kind = true;
    },
  };
}

const runs = (turns: boolean) => {
  for (let run = FROM; run <= TO; run += 1)
    it(
      `run ${String(run)}`,
      trialOn(sql)(
        async (world) => {
          const draw = drawn(run);
          const finance = await someone(world, "finance");
          const { order, payment, price, end } = await paid(world);
          const theirs = aPartner(world, payment.debit ?? "", draw, turns);
          await price(10_000);
          let total = 5_000;
          let isTakenBack = false;
          const press = (refund: SeenRefund, what: "reconcile" | "relaunches") =>
            ask(
              world,
              finance,
              "POST",
              `/v1/studio/refunds/${refund.id}/${what}`,
              { reason: "Une vérification." },
              { "idempotency-key": randomUUID(), "if-match": `"${String(refund.version)}"` },
            );
          /** Makes again whatever may be: refused in the partner's own words, with nothing of that payment in doubt. */
          const relaunches = async () => {
            const refunds = (await theirs.owed()).flat();
            const { state, asks } = await world.payment(order);
            const isClear =
              state === "confirmed" && !asks && refunds.every((each) => !each.asks && each.trouble !== "mismatch");
            for (const refund of refunds) {
              const { statusCode } = await press(refund, "relaunches");
              const may = isClear && refund.state === "exception" && refund.trouble === "refused";
              expect([refund, statusCode]).toEqual([refund, may ? 201 : 409]);
            }
          };
          await ensureStatements(world);
          await theirs.goes(0);
          const steps = ["settles", "settles", "again", "again", "asks", "mood", "time", "time", "ends"] as const;
          for (let left = 5 + draw.upTo(12); left > 0; left -= 1) {
            const step = draw.one(turns ? [...steps, "back" as const] : steps);
            if (step === "settles") theirs.settles();
            if (step === "again") await relaunches();
            if (step === "asks")
              expect((await press(draw.one((await theirs.owed()).flat()), "reconcile")).statusCode).toBe(200);
            if (step === "mood") theirs.be(draw.one(["answers", "answers", "silent", "unreadable"]));
            if (step === "ends" && total === 5_000 && !isTakenBack) {
              await end("not_supplied");
              total = 15_000;
            }
            if (step === "back" && !isTakenBack && draw.chance(0.5)) {
              await world.plays.takeBack(payment.theirs ?? "");
              isTakenBack = true;
            }
            await theirs.goes(draw.one([0, 20 * SECOND, 3 * MINUTE, 15 * MINUTE, 2 * HOUR]));
          }

          // All it has to say is said, and what it refused is made again, by a partner that now does it. One that it never
          // had, however often it left, is closed two days after the last time, once its statements say so too.
          theirs.beKind();
          for (let rounds = 0; rounds < 5; rounds += 1) {
            theirs.settles();
            await theirs.goes(DAY);
            await relaunches();
            await theirs.goes(MINUTE);
          }
          const owed = await theirs.owed();
          if (turns) return allIsSaid(world, owed, theirs.truth, order, isTakenBack);
          for (const chain of owed)
            expect(chain.map(({ reference, state }) => [state, theirs.truth(reference)?.status ?? "none"])).toEqual(
              chain.map((_, at) =>
                at === chain.length - 1
                  ? ["confirmed", "confirmed"]
                  : ["resolved_unpaid", expect.stringMatching(/^(?:failed|none)$/u) as string],
              ),
            );
          expect(owed.reduce((sum, chain) => sum + (chain.at(-1)?.amount ?? 0), 0)).toBe(total);
        },
        undefined,
        false,
      ),
    );
};

/** In the end, what the partner did is in our books, or waits before a person; and nothing else is. */
async function allIsSaid(
  world: PaymentWorld,
  owed: readonly SeenRefund[][],
  truth: (ours: string) => Movement | undefined,
  order: string,
  isTakenBack: boolean,
): Promise<void> {
  const refunds = owed.flat();
  const inDoubt = refunds.some(({ trouble }) => trouble === "mismatch");
  for (const { reference, state, trouble, asks } of refunds) {
    expect([reference, asks]).toEqual([reference, false]);
    const went = truth(reference)?.status === "confirmed";
    // One that ended without paying, and whose money went after all.
    expect([reference, trouble === "mismatch"]).toEqual([reference, went && state !== "confirmed"]);
    if (state === "confirmed") expect([reference, went]).toEqual([reference, true]);
    if (state === "due" || state === "submitted" || state === "exception")
      expect([reference, state, inDoubt && !isTakenBack]).toEqual([reference, state, true]);
  }
  const payment = await world.payment(order);
  expect(payment.state).toBe(isTakenBack ? "reversed" : "confirmed");
  const back = refunds.reduce((sum, { state, amount }) => sum + (state === "confirmed" ? amount : 0), 0);
  const { partner_clearing: held = 0 } = (await world.money(payment)) as { partner_clearing?: number };
  expect(held).toBe((isTakenBack ? 0 : 15_000) - back);
}

describe("a partner that's honest and slow, and finance that makes refunds again", () => {
  runs(false);
});
describe("one that goes back on its word, and takes payments back", () => {
  runs(true);
});
