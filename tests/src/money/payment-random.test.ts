// Payments against a partner that does anything, in any order (T34, T35, T56; F03 to F05, F10;
// docs/plans/stage-4-payments.md sections 3 and 6). The partner here holds the truth: movements that settle, are taken
// back or come twice. Its messages are late, repeated, out of order, bare or without our reference; its record is up to a
// hundred seconds behind; it's silent or unreadable for a while. After each step, what a message told us is in our
// journal, or something will ask. In the end, once it has all been said, our journal holds what it holds.
//
// Each run is drawn from its number, so one that fails is played again by it: `PAYMENT_RUNS=17-17`.
import { PartnerUnreachable, PartnerUnreadable, type Movement } from "@monbro/api/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, SECOND, trialOn, type PaymentWorld, type Seen } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
beforeAll(() => newBooks(sql));
afterAll(async () => {
  await sql`DELETE FROM app.job`;
  await removeOrders(sql);
  await dropBooks(sql);
  await sql.end({ timeout: 5 });
});

const [FROM = 1, TO = 40] = (process.env["PAYMENT_RUNS"] ?? "1-40").split("-").map(Number);
const LAG = 100 * SECOND;

/** The mulberry32 generator: the same numbers for the same seed. */
function drawn(seed: number) {
  let state = seed;
  const next = () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  return {
    upTo: (most: number) => Math.floor(next() * (most + 1)),
    chance: (of: number) => next() < of,
    one: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T,
  };
}

/** A movement the partner holds under one of our references, as it was after each change. */
interface Held {
  readonly ours: string;
  readonly was: { readonly at: bigint; readonly movement: Movement }[];
}
interface Told {
  readonly at: bigint;
  readonly held: Held;
  /** What the message says: the movement as it was, whole or without our reference; or only that it changed. */
  readonly says: Movement | null;
}

function aPartner(world: PaymentWorld, { upTo, chance, one }: ReturnType<typeof drawn>) {
  const held: Held[] = [];
  const messages: Told[] = [];
  /** The last change of each movement that a message we took told of. */
  const heard = new Map<Held, number>();
  let mood: "answers" | "silent" | "unreadable" = "answers";
  let merchant = "";
  const now = () => world.now().epochMicroseconds;
  const last = (each: Held) => each.was.at(-1)?.movement as Movement;

  function becomes(each: Held, movement: Movement) {
    each.was.push({ at: now(), movement });
    const forms = [movement, movement, null, { ...movement, reference: null }];
    for (let copies = chance(0.3) ? 2 : 1; copies > 0; copies -= 1)
      messages.push({ at: now() + BigInt(upTo(10 * MINUTE)) * 1000n, held: each, says: one(forms) });
  }
  function takes(ours: string) {
    const each: Held = { ours, was: [] };
    held.push(each);
    const over = { providerReference: `T-${ours}-${String(held.length)}`, amount: chance(0.15) ? 14_500 : 15_000 };
    const waits = { status: "pending", effectiveAt: null } as const;
    becomes(each, world.movement({ reference: ours }, merchant, { ...over, ...(chance(0.7) ? waits : {}) }));
  }
  function settles(each: Held, sure = false) {
    const movement = last(each);
    if (movement.status === "pending" && (sure || chance(0.7)))
      becomes(
        each,
        chance(0.65)
          ? { ...movement, status: "confirmed", effectiveAt: now() }
          : { ...movement, status: "failed", effectiveAt: null },
      );
    else if (movement.status === "confirmed" && !sure && chance(0.4))
      becomes(each, { ...movement, status: "reversed", reversedAt: now() });
  }
  const answer = (ours: string, lag: number) => {
    if (mood === "silent") throw new PartnerUnreachable("a silence");
    if (mood === "unreadable") throw new PartnerUnreadable("a question", "<html>");
    const then = now() - BigInt(lag) * 1000n;
    const movements = held
      .filter((each) => each.ours === ours)
      .flatMap((each) => each.was.findLast(({ at }) => at <= then)?.movement ?? []);
    return Promise.resolve({ movements, declined: null, raw: "the record" });
  };
  world.partner.startCollection = (asked) => {
    ({ merchant } = asked);
    // It may never arrive, and its answer may be lost.
    if (chance(0.85)) takes(asked.reference);
    if (chance(0.3)) throw new PartnerUnreachable("a lost answer");
    return answer(asked.reference, 0);
  };
  world.partner.lookupCollection = (reference) => answer(reference, upTo(LAG));

  /** Lets time go by, each of its messages at its moment, whoever comes first. */
  async function goes(ms: number) {
    const until = now() + BigInt(ms) * 1000n;
    for (;;) {
      messages.sort((a, b) => Number(a.at - b.at));
      const next = messages[0];
      if (next === undefined || next.at > until) break;
      messages.shift();
      await world.pass(Math.max(0, Number((next.at - now()) / 1000n)));
      const { held: each, says } = next;
      await (says === null ? world.hint({ reference: each.ours }) : world.tell(says));
      await world.work();
      // Without our reference, one that says no money moved is about nothing we know: it tells nothing.
      const change = says === null ? each.was.length - 1 : each.was.findIndex((_, at) => same(each, at, says));
      if (says?.reference !== null || says.status === "confirmed" || says.status === "reversed")
        heard.set(each, Math.max(heard.get(each) ?? -1, change));
      await check();
    }
    await world.pass(Math.max(0, Number((until - now()) / 1000n)));
    await check();
  }
  const same = (each: Held, at: number, says: Movement) => each.was[at]?.movement.status === says.status;

  /** What our journal holds of a movement: nothing, what was taken, or what was taken back. */
  async function posted({ providerReference }: Movement) {
    const [row] = await sql<{ taken: number; back: boolean }[]>`
      SELECT d.taken_xof::int AS taken, EXISTS (SELECT 1 FROM app.journal_entry j
                                                WHERE j.debit_id = d.id AND j.kind = 'payment_taken_back') AS back
      FROM app.debit d WHERE d.provider_reference = ${providerReference}`;
    return row === undefined ? "nothing" : `${row.back ? "back" : "taken"} ${String(row.taken)}`;
  }
  const should = ({ status, amount }: Movement) =>
    status === "confirmed" ? `taken ${String(amount)}` : status === "reversed" ? `back ${String(amount)}` : "nothing";
  const waits = ({ state, debit, trouble, asks }: Seen) =>
    asks || state === "pending" || (state === "to_verify" && (debit === null || trouble === "answers_disagree"));

  async function everyPayment() {
    const orders = await sql<{ id: string }[]>`
      SELECT DISTINCT order_id AS id FROM app.payment WHERE order_id IS NOT NULL AND id <> ALL (${world.earlier})`;
    return (await Promise.all(orders.map(({ id }) => world.payments(id)))).flat();
  }
  /** The debits first told of without our reference: nobody asked for them, and a person matches each. */
  const unaskedDebits = async () => new Set((await world.payments(null)).map(({ theirs }) => theirs));
  /** Nothing a message told of is missing here with nobody left to ask about it. */
  async function check() {
    const payments = await everyPayment();
    const unasked = await unaskedDebits();
    for (const [each, change] of heard) {
      const [payment] = payments.filter(({ reference }) => reference === each.ours);
      if (payment === undefined || waits(payment) || change < each.was.length - 1) continue;
      expect([each.ours, payment.state, await posted(last(each))]).toEqual([
        each.ours,
        payment.state,
        should(last(each)),
      ]);
      if (payment.state === "failed" && !unasked.has(last(each).providerReference))
        expect(last(each).status).toBe("failed");
    }
  }

  return {
    goes,
    held,
    settles,
    takes,
    be: (next: typeof mood) => (mood = next),
    /** All it has to say is said, and its record is asked: what we then hold is what it holds. */
    async ends() {
      mood = "answers";
      for (const each of held) settles(each, true);
      await goes(DAY);
      world.partner.lookupCollection = (reference) => answer(reference, 0);
      await goes(DAY);
      expect(messages).toEqual([]);
      const payments = await everyPayment();
      const unasked = await unaskedDebits();
      for (const each of held) expect(await posted(last(each)), each.ours).toBe(should(last(each)));
      for (const payment of payments.filter(({ repeats }) => repeats === null)) {
        const its = held.filter(({ ours }) => ours === payment.reference).map(last);
        // One first told of without our reference is a debit nobody asked for: a person matches it.
        if (its.some(({ providerReference }) => unasked.has(providerReference))) {
          expect(payment.state).not.toBe("pending");
          continue;
        }
        const states = its
          .filter(({ status }) => status === "confirmed" || status === "reversed")
          .map(({ status, amount }) =>
            status === "confirmed" && amount !== 15_000 ? "to_verify wrong_amount" : status,
          );
        const ours = payments.filter(({ id, repeats }) => id === payment.id || repeats === payment.id);
        expect(ours.map(({ state, trouble }) => [state, trouble].filter(Boolean).join(" ")).toSorted()).toEqual(
          states.length === 0 ? ["failed"] : states.toSorted(),
        );
      }
    },
  };
}

describe("a partner that does anything, in any order", () => {
  for (let run = FROM; run <= TO; run += 1)
    it(
      `run ${String(run)}`,
      trialOn(sql)(
        async (world) => {
          const draw = drawn(run);
          const theirs = aPartner(world, draw);
          const order = await world.order();
          await world.start(order);
          await theirs.goes(0);
          for (let steps = 4 + draw.upTo(10); steps > 0; steps -= 1) {
            const step = draw.one(["settles", "settles", "settles", "again", "pays", "asks", "mood", "time", "time"]);
            const payments = await world.payments(order);
            if (step === "settles") for (const each of theirs.held) theirs.settles(each);
            if (step === "again" && theirs.held.length > 0) theirs.takes(draw.one(theirs.held).ours);
            if (step === "pays") await world.start(order);
            if (step === "asks") await world.check(draw.one(payments.filter(({ repeats }) => repeats === null)).id);
            if (step === "mood") theirs.be(draw.one(["answers", "answers", "silent", "unreadable"]));
            await theirs.goes(draw.one([0, 20 * SECOND, 3 * MINUTE, 15 * MINUTE, 2 * HOUR]));
          }
          await theirs.ends();
        },
        undefined,
        false,
      ),
    );
});
