// Payouts with a partner that is slow, in any order (T34, T40, T41, T42, T56; F14, F16; FQ124; docs/plans/
// stage-4-settlements.md sections 2 to 5). The partner here holds the truth: one movement at most for each instruction.
// An instruction may never arrive or be turned down, an answer may be lost, its messages are late, repeated and out of
// order, its record is up to a hundred seconds behind, and it's silent or unreadable for a while; its statement of each day
// has what left on it. In three runs of four its contract names the most it pays at once. Meanwhile shops sell
// from two branches, buyers open disputes, Studio restricts a shop, the partner can't pay an account any more and its
// owner gives another, and finance sends whatever is ready and asks about what isn't settled. No sale is ever on its way
// or paid twice, none was held when it left, no payout is above that ceiling, and in the end every sale that nothing holds
// was paid once. At each step what a shop reads of its money adds up to its sales, each counted once (M18).
//
// The second partner also goes back on its word, a payout it had failed going after all, and takes payments back. It may
// then pay a sale twice, whoever asks. What holds is that nothing leaves once it told us of money that may have, and that
// whatever it did is in our books or before a person.
//
// Each run is drawn from its number, so one that fails is played again by it: `PAYOUT_RUNS=17-17`. The partner's part in
// each payout is drawn apart, since the payouts' ids, new each time, decide whose turn comes first.
import {
  ensureStatements,
  PartnerUnreachable,
  PartnerUnreadable,
  salesMoney,
  type Movement,
} from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { report, staff } from "../support/money-cases.ts";
import { ask, people, readAs, someone, type Json } from "./asks.ts";
import { statesDaily } from "./correction-world.ts";
import { drawn, type Draw } from "./drawn.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import { verifiedAccount } from "./payout-rows.ts";
import {
  paidShop,
  payoutMovement,
  payoutsOf,
  prepare,
  preview,
  send,
  sold,
  type PaidShop,
  type SeenPayout,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

const sql = appSql(8);
// The preparation reads every shop, a statement has everything its partner did, and each run starts its clock again: the
// next one finds nothing of another's.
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

const [FROM = 1, TO = 40] = (process.env["PAYOUT_RUNS"] ?? "1-10").split("-").map(Number);
const LAG = 100 * SECOND;
/** The most the partner pays at once, run after run: no sale here is above it. */
const CEILINGS = [null, 15_000, 20_000, 30_000] as const;

/** How the runs' payouts ended: runs that send nothing would prove nothing. */
const ends = new Map<string, number>();

type Sale = Awaited<ReturnType<typeof sold>> & { readonly shop: PaidShop };

/** Every payout each sale was sent in, whatever came of it. */
async function sentWith({ sql: own }: PaymentWorld, order: string): Promise<{ reference: string; state: string }[]> {
  return [
    ...(await own<{ reference: string; state: string }[]>`
      SELECT p.reference, p.state FROM app.payout_line l JOIN app.payout p ON p.id = l.payout_id
      WHERE l.order_id = ${order} AND p.sent_at IS NOT NULL ORDER BY p.sent_at, p.id`),
  ];
}

function aPartner(
  world: PaymentWorld,
  sales: readonly Sale[],
  { run, shops, turns }: { readonly run: number; readonly shops: readonly PaidShop[]; readonly turns: boolean },
) {
  /** What's drawn for each payout, by its reference: from the run's number, its shop and its place among that shop's. */
  const draws = new Map<string, Draw>();
  async function numbers() {
    for (const [at, shop] of shops.entries())
      for (const [nth, { reference }] of (await payoutsOf(world, shop)).entries())
        if (!draws.has(reference)) draws.set(reference, drawn(run * 100_000 + at * 1_000 + nth));
  }
  function drawnFor(ours: string): Draw {
    const draw = draws.get(ours);
    if (draw === undefined) throw new Error("a payout nobody sent");
    return draw;
  }
  /** By our references: what it holds of each instruction, as it was after each change. */
  const held = new Map<string, { readonly at: bigint; readonly movement: Movement }[]>();
  const asked = new Map<string, unknown>();
  /** How many times each instruction left. */
  const sent = new Map<string, number>();
  const messages: { readonly at: bigint; readonly ours: string; readonly says: Movement | null }[] = [];
  /** What it last told us of each, by a message or an answer. */
  const told = new Map<string, Movement["status"]>();
  let mood: "answers" | "silent" | "unreadable" = "answers";
  /** In the end, nothing is lost, turned down or failed. */
  let kind = false;
  const now = () => world.now().epochMicroseconds;
  const truth = (ours: string) => held.get(ours)?.at(-1)?.movement;
  const most = CEILINGS[run % CEILINGS.length] ?? null;
  Object.assign(world.partner, {
    payoutNetworks: world.partner.payoutNetworks.map((network) => ({ ...network, mostXof: most })),
  });

  function becomes(ours: string, movement: Movement) {
    const { chance, one, upTo } = drawnFor(ours);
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
      if (movement === undefined) continue;
      const { chance } = drawnFor(ours);
      const again = turns && !kind && movement.status === "failed" && chance(0.3);
      if (!again && (movement.status !== "pending" || (!kind && chance(0.3)))) continue;
      const done = kind || chance(0.5);
      const code = chance(0.3) ? "ACCOUNT_CLOSED" : "REFUSED";
      becomes(
        ours,
        done
          ? { ...movement, status: "confirmed", code: "DONE", effectiveAt: now() }
          : { ...movement, status: again ? "pending" : "failed", code, effectiveAt: null },
      );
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
  world.partner.submitPayout = async (instruction) => {
    const { reference, amount, merchant } = instruction;
    expect(amount).toBeLessThanOrEqual(most ?? Number.POSITIVE_INFINITY);
    // The same instruction each time (T41).
    expect(asked.get(reference) ?? instruction).toEqual(instruction);
    asked.set(reference, instruction);
    // Once, and once more when it never had it.
    const times = (sent.get(reference) ?? 0) + 1;
    sent.set(reference, times);
    expect([reference, times]).toEqual([reference, Math.min(times, 2)]);
    if (!draws.has(reference)) await numbers();
    const { chance, one } = drawnFor(reference);
    const isHeld = held.has(reference);
    // The money leaves now: for none of its sales may anything it told us of have left already.
    if (!isHeld)
      for (const { order } of sales) {
        const all = await sentWith(world, order);
        if (!all.some((its) => its.reference === reference)) continue;
        for (const other of all)
          if (other.reference !== reference)
            expect([other.reference, told.get(other.reference) ?? "failed"]).toEqual([other.reference, "failed"]);
      }
    if (!isHeld && !kind && chance(0.15))
      return { movements: [], declined: one(["NOT_ACCEPTED", "ACCOUNT_CLOSED"]), raw: "turned down" };
    // It may never arrive, and its answer may be lost.
    if (!isHeld && (kind || chance(0.85))) {
      const at = chance(0.7) ? ({ status: "pending", effectiveAt: null } as const) : {};
      const providerReference = `T-${reference}`;
      becomes(reference, payoutMovement(world, { reference, amount }, merchant, { providerReference, ...at }));
    }
    if (!kind && chance(0.3)) throw new PartnerUnreachable("a lost answer");
    return answer(reference, 0);
  };
  world.partner.lookupPayout = (reference) => answer(reference, kind ? 0 : drawnFor(reference).upTo(LAG));
  statesDaily(world, () => [...held.keys()].flatMap((ours) => truth(ours) ?? []));

  /** No sale is on its way, or paid, twice; and a payout that ended says what the partner holds of it. */
  async function check() {
    if (turns) return;
    for (const { order } of sales) {
      const moves = (await sentWith(world, order)).filter(
        ({ reference }) => (truth(reference)?.status ?? "failed") !== "failed",
      );
      expect(moves.length, "one sale on its way, or paid, twice").toBeLessThanOrEqual(1);
    }
    for (const { reference, state } of await payoutsOf(world))
      if (state === "confirmed" || state === "refused")
        expect([reference, state === "confirmed"]).toEqual([reference, truth(reference)?.status === "confirmed"]);
  }

  /** Lets time go by, each of its messages at its moment. */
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
      await (says === null ? world.hint({ reference: ours }, "payout") : world.tell(says));
      await world.work();
    }
    await world.pass(Math.max(0, Number((until - now()) / 1000n)));
    await check();
  }
  return {
    goes,
    settles,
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
          const first = await paidShop(world);
          const shops = [first, await paidShop(world, { of: first }), await paidShop(world)];
          const merchants = [...new Set(shops.map(({ merchant }) => merchant))];
          const owners = new Map<string, string>();
          for (const shop of [shops[0], shops[2]])
            if (shop !== undefined) owners.set(shop.merchant, await staff(world, shop, "owner"));
          const reads = async (shop: PaidShop | undefined) => {
            if (shop === undefined) return;
            const its = sales.filter((sale) => sale.shop.branch === shop.branch);
            await addsUp(world, owners.get(shop.merchant) ?? "", shop, its);
          };
          const sales: Sale[] = [];
          const [disputed, restricted, takenBack] = [new Set<string>(), new Set<string>(), new Set<string>()];
          const theirs = aPartner(world, sales, { run, shops, turns });
          const sells = async () => {
            const shop = draw.one(shops);
            sales.push({ ...(await sold(world, shop, draw.one([4_000, 9_000, 15_000]))), shop });
            // No two at one instant: which comes first is the run's, not their ids'.
            world.clock.advance(1);
          };
          const status = (merchant: string, is: "approved" | "restricted") =>
            world.sql`UPDATE app.verification SET status = ${is} WHERE merchant_id = ${merchant} AND status <> ${is}`;

          /** Finance sends all that's ready. What leaves is held by nothing we made hold it. */
          const sends = async () => {
            const waiting = (await payoutsOf(world)).filter(({ state }) => state === "preparing");
            if (waiting.length === 0) return;
            const read = await preview(
              world,
              finance,
              waiting.map(({ id }) => id),
            );
            const { statusCode } = await send(world, finance, read["preview_id"]);
            const ids = (read["payouts"] as { id: string }[]).map(({ id }) => id);
            expect(statusCode).toBe(ids.length === 0 ? 409 : 201);
            for (const payout of await payoutsOf(world)) {
              if (!ids.includes(payout.id)) continue;
              const its = sales.filter(({ order }) => payout.pays.includes(order));
              expect(its.reduce((sum, { xof }) => sum + xof, 0)).toBe(payout.amount);
              for (const { order, shop } of its) {
                expect([order, disputed.has(order), restricted.has(shop.merchant)]).toEqual([order, false, false]);
                expect(await sentOrNot(world, order)).toEqual({ old: true, paid: true });
              }
            }
          };
          /** A shop whose account the partner can't pay gives another. */
          const accounts = async () => {
            for (const merchant of merchants) {
              const at = new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();
              await world.sql.begin(async (tx) => {
                const gone = await tx`
                  UPDATE app.payout_account a SET replaced_at = ${at}, version = version + 1
                  WHERE merchant_id = ${merchant} AND replaced_at IS NULL
                    AND EXISTS (SELECT 1 FROM app.payout p WHERE p.account_id = a.id AND p.refusal = 'account')
                  RETURNING 1`;
                if (gone.length > 0) await verifiedAccount(tx, merchant, at);
              });
            }
          };

          for (let first = 2 + draw.upTo(3); first > 0; first -= 1) await sells();
          await ensureStatements(world);
          await prepare(world);
          await theirs.goes(3 * DAY);
          const steps = [
            ...["sells", "sends", "sends", "sends", "sends", "settles", "settles", "settles", "days", "days", "days"],
            ...["asks", "mood", "time", "disputes", "restricts", "accounts"],
          ] as const;
          for (let left = 12 + draw.upTo(14); left > 0; left -= 1) {
            const step = draw.one(turns ? [...steps, "back" as const] : steps);
            if (step === "sells" && sales.length < 8) await sells();
            if (step === "sends") await sends();
            // What's asked for days is asked about every hour: most of it settles before.
            if (step === "settles" || step === "days") theirs.settles();
            if (step === "accounts") await accounts();
            if (step === "asks") {
              // Shop by shop: whichever was made first of two made together.
              const sentOnes = (await Promise.all(shops.map((shop) => payoutsOf(world, shop))))
                .flat()
                .filter(({ amount }) => amount !== null);
              if (sentOnes.length > 0) {
                const path = `/v1/studio/payouts/${draw.one(sentOnes).id}/reconcile`;
                const { statusCode } = await ask(world, finance, "POST", path, { reason: "Une vérification." });
                expect(statusCode).toBe(200);
              }
            }
            if (step === "mood") theirs.be(draw.one(["answers", "answers", "silent", "unreadable"]));
            if (step === "disputes") {
              const { order, payment, buyer } = draw.one(sales);
              if (!disputed.has(order) && !takenBack.has(order) && draw.chance(0.5)) {
                await report(world, buyer, payment.id, "defective");
                disputed.add(order);
              }
            }
            if (step === "restricts") {
              const merchant = draw.one(merchants);
              if (restricted.delete(merchant)) await status(merchant, "approved");
              else {
                await status(merchant, "restricted");
                restricted.add(merchant);
              }
            }
            if (step === "back" && draw.chance(0.5)) {
              const { order, payment } = draw.one(sales);
              if (!takenBack.has(order)) await world.plays.takeBack(payment.theirs ?? "");
              takenBack.add(order);
            }
            await theirs.goes(step === "days" ? DAY : draw.one([0, 20 * SECOND, 3 * MINUTE, 2 * HOUR]));
            await reads(shops[left % shops.length]);
          }

          // Nothing holds a shop any more, and the partner does all it's asked.
          for (const merchant of merchants) await status(merchant, "approved");
          restricted.clear();
          theirs.beKind();
          for (let rounds = 0; rounds < 4; rounds += 1) {
            theirs.settles();
            await theirs.goes(MINUTE);
            await accounts();
            await theirs.goes(4 * DAY);
            await sends();
            await theirs.goes(HOUR);
          }
          theirs.settles();
          await theirs.goes(DAY);
          for (const shop of shops) await reads(shop);

          // In the end, what the partner did is in our books, or waits before a person; and nothing else is.
          const payouts = await payoutsOf(world);
          for (const payout of payouts) isSettled(payout, theirs.truth(payout.reference), turns);
          for (const { state, refusal, trouble } of payouts) {
            const end = [state, refusal, trouble].filter((word) => word !== null).join(" ");
            ends.set(end, (ends.get(end) ?? 0) + 1);
          }
          for (const { order, xof } of sales) {
            const paid = payouts.filter(({ state, pays }) => state === "confirmed" && pays.includes(order));
            expect(paid.length).toBeLessThanOrEqual(1);
            const { state, amount } = await readsAs(world, order);
            expect([state === "paid", amount]).toEqual([paid.length === 1, xof]);
            // Whatever nothing holds was paid.
            if (!turns) expect([order, state]).toEqual([order, paid.length === 1 ? "paid" : "held"]);
            if (!turns && paid.length === 0) expect(disputed.has(order)).toBe(true);
          }
        },
        undefined,
        false,
      ),
    );
};

function isSettled({ reference, state, trouble, asks }: SeenPayout, movement: Movement | undefined, turns: boolean) {
  expect([reference, asks]).toEqual([reference, false]);
  if (state === "preparing" || state === "dropped") return;
  const went = movement?.status === "confirmed";
  expect([reference, state]).toEqual([reference, state === "confirmed" ? "confirmed" : "refused"]);
  if (state === "confirmed") expect([reference, went]).toEqual([reference, true]);
  // One that ended without paying, and whose money went after all.
  else expect([reference, trouble]).toEqual([reference, went && turns ? "mismatch" : null]);
  if (!turns) expect([reference, went]).toEqual([reference, state === "confirmed"]);
}
/**
 * What the shop reads of its money (getBranchFinances). A sale's share is at the partner until a payout is received that
 * the partner neither contradicts nor leaves in doubt for a day, and nothing is once it took the payment back, unless a
 * payout had left with it. The sums within add up, and so do the pages they name.
 */
async function addsUp(world: PaymentWorld, owner: string, shop: PaidShop, sales: readonly Sale[]) {
  const read = async (operation: string, page: string) =>
    readAs(operation, await ask(world, owner, "GET", `/v1/branches/${shop.branch}/${page}`));
  const money = (await read("getBranchFinances", "finances")) as Record<string, number>;
  const expected = { at_partner_xof: 0, paid_out_xof: 0, to_give_back_xof: 0 };
  const at = new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();
  for (const { order, xof } of sales) {
    const [its] = await world.sql<{ gone: boolean; sent: boolean; received: boolean; owes: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM app.payment y WHERE y.debit_id = o.paid_by AND y.state = 'reversed') AS gone,
             p.id IS NOT NULL AS sent,
             coalesce(p.state = 'confirmed' AND p.trouble IS NULL
                      AND coalesce(${at}::timestamptz - p.ask_since < interval '1 day', true), false) AS received,
             -- What it was paid above its price, until the partner gave it back.
             NOT EXISTS (SELECT 1 FROM app.refund r WHERE r.debit_id = o.paid_by AND r.state IN ('confirmed', 'cancelled')) AS owes
      FROM app.paid_order o
      LEFT JOIN (app.payout_line l JOIN app.payout p ON p.id = l.payout_id AND p.sent_at IS NOT NULL)
        ON l.order_id = o.id AND l.pays
      WHERE o.id = ${order}`;
    if (its === undefined) throw new Error("no such sale");
    if (its.received) expected.paid_out_xof += xof;
    else if (its.sent || !its.gone) expected.at_partner_xof += xof;
    if (its.owes) expected.to_give_back_xof += 15_000 - xof;
  }
  expect(money).toMatchObject({ ...expected, undecided_xof: 0, to_return_xof: 0 });
  const { ready_xof: ready = 0, on_its_way_xof: leaving = 0, waiting_xof: waiting = 0, blocked_xof: held = 0 } = money;
  expect(ready + leaving + waiting + held).toBe(expected.at_partner_xof);
  const total = (page: Json) =>
    (page["items"] as { amount_xof: number }[]).reduce((sum, one) => sum + one.amount_xof, 0);
  expect(total(await read("listBranchBlockedSales", "blocked-sales?limit=100"))).toBe(held);
  expect(total(await read("listBranchPayouts", "payouts?limit=100&state=paid"))).toBe(expected.paid_out_xof);
}
/** Whether its forty-eight hours had gone by, and its payment stood, when it was sent. */
async function sentOrNot({ sql: own }: PaymentWorld, order: string) {
  const [its] = await own<{ old: boolean; paid: boolean }[]>`
    SELECT o.handed_over_at + interval '48 hours' <= p.approved_at AS old,
           EXISTS (SELECT 1 FROM app.payment y WHERE y.debit_id = o.paid_by AND y.state = 'confirmed') AS paid
    FROM app.paid_order o JOIN app.payout_line l ON l.order_id = o.id AND l.pays JOIN app.payout p ON p.id = l.payout_id
    WHERE o.id = ${order}`;
  return its;
}
const readsAs = async (world: PaymentWorld, order: string) => {
  const [its] = await world.sql.begin(
    (tx) => tx<{ state: string; amount: number }[]>`
      SELECT s.state, s.amount_xof AS amount FROM (${salesMoney(tx, tx`o.id = ${order}`, world.now())}) s`,
  );
  if (its === undefined) throw new Error("no such sale");
  return its;
};

describe("a partner that's honest and slow, and shops that sell, are disputed and restricted", () => {
  runs(false);
});
describe("one that goes back on its word, and takes payments back", () => {
  runs(true);
});
it.runIf(FROM === 1 && TO >= 10)("together, they saw every end a payout has", () => {
  const seen = ["confirmed", "refused other", "refused account", "refused other mismatch", "dropped"];
  expect([...ends.keys()]).toEqual(expect.arrayContaining(seen));
  expect(ends.get("confirmed")).toBeGreaterThan(25);
});
