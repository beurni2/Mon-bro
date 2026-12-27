// A refund or a payout that the partner says it never had (spec §15 to §17; S10, S11; T24, T34, T41, T42; F14, F16; FQ126,
// FQ128; docs/plans/stage-4-never-had.md): the very same one goes again by itself once, an hour after it left, if nothing
// holds it by then. After two days of its record without it (./never-had-days.test.ts), it's closed as one that failed,
// once the statements of those days have come without it (./never-had-statements.test.ts). A payout's sales are then free, a
// decision that waited for it is applied, and a refund is finance's to have made again. After each test, our books add up;
// and unless it speaks for the partner, they're the simulated partner's too (./payment-world.ts).
import { randomUUID } from "node:crypto";
import { ensureStatements, PartnerUnreachable, type Movement } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { operator, report, suspended } from "../support/money-cases.ts";
import { answered, ask, people, readAs, someone, type Json } from "./asks.ts";
import { correct, lineFor, two } from "./correction-world.ts";
import {
  CLOSED,
  decided,
  heldBy,
  KINDS,
  lost,
  payoutLost,
  pressed,
  refundLost,
  type Kind,
  type Lost,
  type PayoutLost,
} from "./never-had-world.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, paid, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import { verifiedAccount } from "./payout-rows.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutMovement,
  payoutsOf,
  prepare,
  recordPayout,
  sendNow,
  sendsOf,
  sold,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { amend, differencesOf, nextDay, today } from "./statement-world.ts";

const sql = appSql(8);
beforeAll(() => removeOrders(sql, []));
// A statement is of a whole day's books: each test has its own.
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
/** Two days after it last left aren't over; then they are, and so is the wait for the next question, six hours by then. */
const NEARLY = 46 * HOUR;
const OVER = 10 * HOUR;

describe("goes again by itself once, the very same (T41)", () => {
  it.each(KINDS)(
    "a %s, an hour after it left; still never had two days after that, it's closed as one that failed",
    (kind) =>
      scripted(async (world) => {
        const its = await lost(world, kind);
        await world.pass(59 * MINUTE);
        expect([its.sends(), await its.look()]).toMatchObject([1, { state: "submitted", sends: false }]);
        await world.pass(10 * MINUTE);
        expect([its.sends(), await its.look()]).toMatchObject([2, { state: "submitted", said: "not_received" }]);
        await world.pass(NEARLY);
        expect([its.sends(), await its.look()]).toMatchObject([2, { state: "submitted", trouble: null }]);
        await world.pass(OVER);
        expect([its.sends(), await its.look()]).toMatchObject([2, CLOSED[kind]]);
        expect(await its.steps()).toEqual([
          "created",
          kind === "refund" ? "sent" : "sent by an operator",
          "answered not_received",
          "sent",
          "failed",
        ]);
      })(),
  );
  it(
    "not a moment before its hour, nor closed one before its two days",
    scripted(async (world) => {
      const { id, look, sends } = await refundLost(world);
      world.clock.advance(HOUR - 20 * SECOND);
      await pressed(world, "refund", id);
      await world.work();
      expect(sends()).toBe(1);
      world.clock.advance(20 * SECOND);
      await pressed(world, "refund", id);
      await world.work();
      expect(sends()).toBe(2);
      await world.pass(2 * DAY - 20 * SECOND);
      expect(await pressed(world, "refund", id)).toMatchObject({ trouble: "late", no_trace: false });
      world.clock.advance(20 * SECOND);
      expect(await pressed(world, "refund", id)).toMatchObject({ trouble: "refused", no_trace: true });
      expect(await look()).toMatchObject(CLOSED.refund);
    }),
  );
  it(
    "a refund closed so is finance's to have made again",
    scripted(async (world) => {
      const { id, all, look, sale } = await refundLost(world);
      await world.pass(3 * DAY);
      const finance = await someone(world, "finance");
      const seen = await look();
      const again = await ask(
        world,
        finance,
        "POST",
        `/v1/studio/refunds/${id}/relaunches`,
        { reason: "Le partenaire dit n'avoir jamais reçu la demande." },
        { "idempotency-key": randomUUID(), "if-match": `"${String(seen?.version)}"` },
      );
      expect(again.statusCode).toBe(201);
      const made = (await all()).find(({ replaces }) => replaces === id);
      if (made === undefined) throw new Error("none made again");
      world.recordRefund(world.refundMovement(made, await world.merchantOf(sale.order)));
      await world.pass(MINUTE);
      expect((await all()).map(({ state }) => state)).toEqual(["resolved_unpaid", "confirmed"]);
    }),
  );
  it(
    "the sales of a payout closed so join another, and are paid once",
    scripted(async (world) => {
      const { admin, shop, sale } = await payoutLost(world);
      await world.pass(3 * DAY);
      const [, next] = await payoutsOf(world, shop);
      expect(next).toMatchObject({ state: "preparing", pays: [sale.order] });
      if (next === undefined) throw new Error("no other payout");
      // Nobody refused that money: it never left.
      const finance = await someone(world, "finance");
      expect(await answered(world, finance, "getStudioPayout", `/v1/studio/payouts/${next.id}`)).toMatchObject({
        refused_before: 0,
      });
      recordPayout(world, payoutMovement(world, { ...next, amount: 15_000 }, shop.merchant));
      await sendNow(world, admin, [next.id]);
      await world.work();
      expect(await payoutsOf(world, shop)).toMatchObject([{ state: "refused" }, { state: "confirmed" }]);
      expect(await world.money(await world.payment(sale.order))).toEqual({});
    }),
  );
  it.each([
    ["refund", "ten minutes", 10 * MINUTE, 1],
    ["payout", "ten minutes", 10 * MINUTE, 1],
    ["refund", "two hours", 2 * HOUR, 2],
    ["payout", "two hours", 2 * HOUR, 2],
  ] as const)(
    "where the partner moves the money of a %s each time it's asked, and its record is %s behind, it's asked no more than it should",
    (kind, _, behind, times) =>
      scripted(async (world) => {
        const made: { readonly at: bigint; readonly movement: Movement }[] = [];
        const now = () => world.now().epochMicroseconds;
        const moves = (movement: Movement) => {
          const providerReference = `${movement.providerReference}-${String(made.length)}`;
          made.push({ at: now(), movement: { ...movement, providerReference } });
          return Promise.reject(new PartnerUnreachable("the answer was lost"));
        };
        const record = (reference: string) =>
          Promise.resolve({
            movements: made
              .filter(({ at, movement }) => movement.reference === reference && now() - at > BigInt(behind) * 1000n)
              .map(({ movement }) => movement),
            declined: null,
            raw: "a late record",
          });
        const { partner } = world;
        partner.lookupRefund = record;
        partner.lookupPayout = record;
        partner.requestRefund = ({ merchant, ...its }) => moves(world.refundMovement(its, merchant ?? ""));
        partner.submitPayout = ({ merchant, ...its }) => moves(payoutMovement(world, its, merchant));
        if (kind === "refund") await (await paid(world)).price(10_000);
        else {
          const admin = await operator(world, "admin");
          const shop = await paidShop(world);
          await sold(world, shop);
          await world.pass(HELD_FOR);
          await prepare(world);
          await sendNow(world, admin, [(await onlyPayout(world, shop)).id]);
        }
        await world.pass(DAY);
        expect(made).toHaveLength(times);
      })(),
  );
  it.each(KINDS)("a %s that nobody could ask about for three days goes again, and isn't closed", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      const down = new PartnerUnreachable("it's down");
      Object.assign(world.script, { refund: down, payout: down });
      await world.pass(3 * DAY);
      expect(its.sends()).toBe(1);
      its.record();
      await world.pass(7 * HOUR);
      expect([its.sends(), await its.look()]).toMatchObject([2, { state: "submitted", trouble: null }]);
    })(),
  );
});

/** Its record says again that it has nothing, an hour after it left: the worker's next turn would send it. */
async function aboutToGo(world: PaymentWorld, kind: Kind, its: Lost): Promise<void> {
  world.clock.advance(HOUR);
  await pressed(world, kind, its.id);
  expect([its.sends(), await its.look()]).toMatchObject([1, { state: "submitted", sends: true }]);
}

describe("goes again only on a word just heard (T41)", () => {
  const about = async (world: PaymentWorld, kind: Kind) => {
    const its = await lost(world, kind);
    await aboutToGo(world, kind, its);
    return its;
  };
  it.each(KINDS)("a %s, not when nobody answered the question asked since", (kind) =>
    scripted(async (world) => {
      const { id, sends, look, record } = await about(world, kind);
      Object.assign(world.script, { [kind]: new PartnerUnreachable("a silence") });
      world.clock.advance(20 * SECOND);
      const name = kind === "refund" ? "StudioRefund" : "StudioPayout";
      const asked = await answered(
        ...([
          world,
          await someone(world, "finance"),
          `reconcile${name}`,
          `/v1/studio/${kind}s/${id}/reconcile`,
        ] as const),
        { reason: "Cet argent est toujours attendu." },
      );
      expect(asked["reply"]).not.toBe("answered");
      await world.pass(5 * MINUTE);
      expect(sends()).toBe(1);
      record();
      await world.pass(HOUR);
      expect([sends(), await look()]).toMatchObject([2, { state: "submitted", said: "not_received" }]);
    })(),
  );
  it.each(KINDS)("a %s, nor ten minutes after that word: its record is asked first, and may have it", (kind) =>
    scripted(async (world) => {
      const { sends, look, movement, record } = await about(world, kind);
      // Nothing ran meanwhile.
      world.clock.advance(10 * MINUTE);
      record(movement());
      await world.work();
      expect([sends(), await look()]).toMatchObject([1, { state: "confirmed", trouble: null }]);
    })(),
  );
  it.each(KINDS)("a %s, nor while a message about it waits for its turn", (kind) =>
    scripted(async (world) => {
      const { sends, look, movement } = await about(world, kind);
      await world.tell(movement({ status: "pending", effectiveAt: null }));
      await world.sql`UPDATE app.job SET run_at = run_at + interval '1 minute' WHERE kind = 'partner.message'`;
      await world.work();
      expect(sends()).toBe(1);
      await world.pass(HOUR);
      expect([sends(), await look()]).toMatchObject([1, { state: "exception", trouble: "mismatch", asks: true }]);
    })(),
  );
});

describe("a refund that never left is kept here while its payment is in doubt (T39, T41)", () => {
  /** Its payment is in doubt: something changed of it, and nobody answers what. */
  const doubted = async (world: PaymentWorld) => {
    const its = await refundLost(world);
    world.script.answer = new PartnerUnreachable("a silence");
    await world.hint(its.sale.payment);
    await world.pass(2 * HOUR);
    expect([its.sends(), await its.look()]).toMatchObject([1, { state: "submitted", sends: false }]);
    expect(await pressed(world, "refund", its.id)).toMatchObject({ next_sending: "kept" });
    return its;
  };
  it(
    "and still asked about: its record may have it at last",
    scripted(async (world) => {
      const { look, sends, movement, record } = await doubted(world);
      record(movement());
      await world.pass(HOUR);
      expect([sends(), await look()]).toMatchObject([1, { state: "confirmed", trouble: null }]);
    }),
  );
  it(
    "and goes once that's settled, when its record still has nothing",
    scripted(async (world) => {
      const { sends } = await doubted(world);
      world.script.answer = null;
      await world.pass(HOUR);
      expect(sends()).toBe(2);
    }),
  );
  it.each([
    ["a minute after it left", 0],
    ["as it's about to go again", 1],
  ])(
    "one whose payment the partner took back %s never goes again, and is cancelled once nothing says that it was made",
    (_, hours) =>
      scripted(async (world) => {
        const its = await refundLost(world);
        const { id, sale, look, sends } = its;
        await (hours === 0 ? world.pass(MINUTE) : aboutToGo(world, "refund", its));
        await world.plays.takeBack(sale.payment.theirs ?? "");
        // The partner's message is read first.
        await world.sql`UPDATE app.job SET run_at = run_at + interval '1 minute' WHERE kind = 'refund.follow'`;
        await world.work();
        expect(await look()).toMatchObject({ state: "submitted" });
        await world.pass(3 * HOUR);
        expect([sends(), await look()]).toMatchObject([1, { state: "submitted", sends: false }]);
        expect(await pressed(world, "refund", id)).toMatchObject({ next_sending: "kept", taken_back_xof: 15_000 });
        await world.pass(NEARLY - (3 + hours) * HOUR);
        expect(await look()).toMatchObject({ state: "submitted" });
        await world.pass(OVER);
        expect([sends(), await look()]).toMatchObject([1, { state: "cancelled", trouble: null }]);
        expect(await world.money(await world.payment(sale.order))).toEqual({});
      })(),
  );
});

describe("a payout that never left is held as any sale is, before it goes again (T42; F14)", () => {
  const restricted = (world: PaymentWorld, { shop }: PayoutLost, on = true) =>
    world.sql`UPDATE app.verification SET status = ${on ? "restricted" : "approved"} WHERE merchant_id = ${shop.merchant}`;
  /** The shop is paid on another account from now on. */
  const movedAccount = async (world: PaymentWorld, { shop }: PayoutLost) => {
    const at = new Date(Number(world.now().epochMicroseconds / 1000n)).toISOString();
    await world.sql.begin(async (tx) => {
      await tx`UPDATE app.payout_account SET replaced_at = ${at}, version = version + 1 WHERE id = ${shop.account}`;
      await verifiedAccount(tx, shop.merchant, at);
    });
  };
  const HOLDS: Readonly<
    Record<string, readonly [reason: string, next: string, (world: PaymentWorld, its: PayoutLost) => Promise<unknown>]>
  > = {
    "its buyer reports a problem": [
      "dispute",
      "kept",
      (world, { sale }) => report(world, sale.buyer, sale.payment.id, "defective"),
    ],
    "its shop is restricted": ["shop_restricted", "kept", restricted],
    "its branch is suspended": ["shop_restricted", "kept", (world, { shop, admin }) => suspended(world, shop, admin)],
    // Whatever becomes of that account, this payout is for the one before.
    "its shop is paid on another account": ["account_not_verified", "none", movedAccount],
  };
  const reasons = (read: Json): unknown[] => (read["kept_by"] as Json[]).map(({ reason }) => reason);
  it.each(Object.entries(HOLDS))(
    "%s: it never goes again, and its sale is held once it's closed",
    (_, [reason, next, holds]) =>
      scripted(async (world) => {
        const its = await payoutLost(world);
        const { admin, shop, sale, id, look, sends } = its;
        await world.pass(2 * MINUTE);
        world.clock.advance(20 * SECOND);
        expect(await pressed(world, "payout", id)).toMatchObject({ next_sending: "again", kept_by: [] });
        await holds(world, its);
        world.clock.advance(20 * SECOND);
        const read = await pressed(world, "payout", id);
        expect([read["next_sending"], reasons(read)]).toEqual([next, next === "kept" ? [reason] : []]);
        await world.pass(NEARLY);
        // Asked about all along, and still what an operator sent.
        expect([sends(), await look()]).toMatchObject([1, { state: "submitted", sends: false, pays: [sale.order] }]);
        await world.pass(OVER);
        expect([sends(), await look()]).toMatchObject([1, CLOSED.payout]);
        expect(await heldBy(world, admin, sale.order)).toEqual([reason]);
        expect(await payoutsOf(world, shop)).toHaveLength(1);
        expect(await world.money(await world.payment(sale.order))).toEqual({
          ...{ partner_clearing: 15_000, merchant_eligible: 15_000 },
        });
      })(),
  );
  it(
    "a sale that its buyer's dispute left to the shop waits again, and so does the payout",
    scripted(async (world) => {
      const its = await payoutLost(world);
      await world.pass(2 * MINUTE);
      await decided(world, its, "supplied_as_agreed");
      await world.pass(DAY);
      expect([its.sends(), await its.look()]).toMatchObject([1, { state: "submitted" }]);
      expect(await pressed(world, "payout", its.id)).toMatchObject({ next_sending: "kept", kept_by: [] });
    }),
  );
  it(
    "Studio reads all that keeps it here, each once, the oldest first, and where it's followed (S11)",
    scripted(async (world) => {
      const its = await payoutLost(world, [15_000, 9_000, 6_000]);
      const [, second, third] = its.sales;
      if (second === undefined || third === undefined) throw new Error("three sales");
      const cases = [];
      for (const { buyer, payment } of [third, second]) {
        world.clock.advance(MINUTE);
        cases.push(await report(world, buyer, payment.id, "defective"));
      }
      world.clock.advance(MINUTE);
      await suspended(world, its.shop, its.admin);
      world.clock.advance(MINUTE);
      const read = await pressed(world, "payout", its.id);
      expect(read).toMatchObject({
        next_sending: "kept",
        kept_by: [
          ...cases.map(({ id, reference }) => ({ reason: "dispute", followed_in: { id, reference } })),
          { reason: "shop_restricted" },
        ],
      });
      expect(reasons(read)).toHaveLength(3);
    }),
  );
  it(
    "an account changed while nobody could ask about it keeps it here too",
    scripted(async (world) => {
      const its = await payoutLost(world);
      world.script.payout = new PartnerUnreachable("it's down");
      await world.pass(2 * MINUTE);
      await movedAccount(world, its);
      await world.pass(4 * DAY);
      its.record();
      await world.pass(7 * HOUR);
      expect([its.sends(), await its.look()]).toMatchObject([1, { state: "submitted", sends: false }]);
      await world.pass(2 * DAY);
      expect([its.sends(), await its.look()]).toMatchObject([1, CLOSED.payout]);
    }),
  );
  it(
    "goes again once what held it has ended",
    scripted(async (world) => {
      const its = await payoutLost(world);
      await world.pass(MINUTE);
      await restricted(world, its);
      await world.pass(2 * HOUR);
      expect([its.sends(), await its.look()]).toMatchObject([1, { state: "submitted", sends: false }]);
      await restricted(world, its, false);
      await world.pass(HOUR);
      expect(its.sends()).toBe(2);
      its.record(its.movement());
      await world.pass(HOUR);
      expect([its.sends(), await its.look()]).toMatchObject([2, { state: "confirmed" }]);
    }),
  );
  it(
    "is looked at again as it leaves: a report that came since the partner said so keeps it here",
    scripted(async (world) => {
      const { sale, id, look, sends } = await payoutLost(world);
      world.clock.advance(HOUR);
      await pressed(world, "payout", id);
      // It's the worker's turn, and it would leave.
      expect(await look()).toMatchObject({ state: "submitted", sends: true });
      await report(world, sale.buyer, sale.payment.id, "defective");
      await world.pass(HOUR);
      expect([sends(), await look()]).toMatchObject([1, { state: "submitted", sends: false }]);
    }),
  );
  it(
    "with several sales, one that's held keeps the others here until it's closed; then the next payout has them, without it (FQ148)",
    scripted(async (world) => {
      const { shop, sales, look, sends } = await payoutLost(world, [15_000, 9_000, 6_000]);
      const [first, second, third] = sales;
      if (first === undefined || second === undefined || third === undefined) throw new Error("three sales");
      await world.pass(MINUTE);
      await report(world, second.buyer, second.payment.id, "different");
      await world.pass(3 * DAY);
      expect([sends(), await look()]).toMatchObject([1, CLOSED.payout]);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { state: "refused" },
        { state: "preparing", pays: [first.order, third.order] },
      ]);
    }),
  );
});

describe("Studio says whether it goes once more, and whether the partner ever had it (S10, S11; T41)", () => {
  it.each(KINDS)(
    "of a %s: yes until it left a second time, then that it has no trace of it, until it says that it failed",
    (kind) =>
      scripted(async (world) => {
        const its = await lost(world, kind);
        world.clock.advance(20 * SECOND);
        expect(await pressed(world, kind, its.id)).toMatchObject({ next_sending: "again", no_trace: false });
        world.clock.advance(HOUR);
        expect(await pressed(world, kind, its.id)).toMatchObject({ next_sending: "again" });
        expect(its.sends()).toBe(1);
        await world.work();
        world.clock.advance(20 * SECOND);
        expect(await pressed(world, kind, its.id)).toMatchObject({ next_sending: "none", no_trace: false });
        expect(its.sends()).toBe(2);
        await world.pass(3 * DAY);
        const finance = await someone(world, "finance");
        const read = () =>
          answered(
            world,
            finance,
            kind === "refund" ? "getStudioRefund" : "getStudioPayout",
            `/v1/studio/${kind}s/${its.id}`,
          );
        const closed = await read();
        expect([closed["no_trace"], closed["next_sending"]]).toEqual([true, undefined]);
        // Its record has one that failed, after all.
        its.record(its.movement({ status: "failed", code: "REFUSED" }));
        await world.tell(its.movement({ status: "failed", code: "REFUSED" }));
        await world.pass(HOUR);
        expect(await read()).toMatchObject({ no_trace: false, partner: { status: "failed" } });
        expect(await its.look()).toMatchObject(CLOSED[kind]);
      })(),
  );
  it.each(KINDS)(
    "of a %s sent again without an answer: nothing, since what it said before was of the first; then no more",
    (kind) =>
      scripted(async (world) => {
        const its = await lost(world, kind);
        const silence = () => Promise.reject(new PartnerUnreachable("a silence"));
        Object.assign(world.partner, { [kind === "refund" ? "requestRefund" : "submitPayout"]: silence });
        world.clock.advance(HOUR);
        await pressed(world, kind, its.id);
        await world.work();
        expect((await its.steps()).slice(-2)).toEqual(["sent", "no_answer"]);
        const read = await answered(
          world,
          await someone(world, "finance"),
          kind === "refund" ? "getStudioRefund" : "getStudioPayout",
          `/v1/studio/${kind}s/${its.id}`,
        );
        expect(read).toMatchObject({ partner: { status: "not_received" } });
        expect(read).not.toHaveProperty("next_sending");
        world.clock.advance(20 * SECOND);
        expect(await pressed(world, kind, its.id)).toMatchObject({ next_sending: "none" });
      })(),
  );
  it.each(KINDS)("of a %s it refused: that it had it", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      its.record(its.movement({ status: "failed", code: "REFUSED" }));
      await world.pass(HOUR);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
      const finance = await someone(world, "finance");
      const list = await answered(
        world,
        finance,
        kind === "refund" ? "listStudioRefunds" : "listStudioPayouts",
        `/v1/studio/${kind}s?limit=50`,
      );
      const row = (list["items"] as Json[]).find(({ id }) => id === its.id);
      expect(row).toMatchObject({ no_trace: false });
    })(),
  );
});

describe("made after all, once it was closed (T41, F16)", () => {
  const readBy = async (world: PaymentWorld, kind: Kind, id: string): Promise<Json> =>
    answered(
      world,
      await someone(world, "finance"),
      kind === "refund" ? "getStudioRefund" : "getStudioPayout",
      `/v1/studio/${kind}s/${id}`,
    );
  /** What the partner says of one that was closed. */
  const SINCE = {
    "was done, for another sum": (world, _, { movement }) => world.tell(movement({ amount: movement().amount - 100 })),
    "is under way": (world, _, { movement }) =>
      world.tell(movement({ status: "pending", code: "IN_PROGRESS", effectiveAt: null })),
    "has a code nobody mapped": (world, _, { movement }) =>
      world.tell(movement({ status: "unknown", code: "A_NEW_CODE", effectiveAt: null })),
    "has changed": (world, kind, { movement }) => world.hint({ reference: movement().reference ?? "" }, kind),
  } as const satisfies Record<string, (world: PaymentWorld, kind: Kind, its: Lost) => Promise<unknown>>;
  it.each(Object.keys(SINCE) as (keyof typeof SINCE)[])(
    "a refund that the partner then says %s isn't said to have given nothing, before its record says so",
    (word) =>
      scripted(async (world) => {
        const its = await refundLost(world);
        await world.pass(3 * DAY);
        expect(await readBy(world, "refund", its.id)).toMatchObject({ trouble: "refused", no_trace: true });
        await SINCE[word](world, "refund", its);
        // Its record has nothing of it yet, then nobody can ask about it.
        const since = { state: "to_verify", trouble: "mismatch", no_trace: false, can_check: true, can_resend: false };
        await world.pass(0);
        expect([(await its.look())?.asks, await readBy(world, "refund", its.id)]).toMatchObject([true, since]);
        world.script.refund = new PartnerUnreachable("it's down");
        await world.pass(DAY);
        expect(await readBy(world, "refund", its.id)).toMatchObject(since);
      })(),
  );
  it.each([
    ["refund", "never had", { trouble: "refused", can_resend: true, no_trace: true }],
    ["refund", "refused", { trouble: "refused", can_resend: true, no_trace: false }],
    ["payout", "never had", { state: "refused", no_trace: true }],
    ["payout", "refused", { state: "refused", no_trace: false }],
  ] as const)("a %s it %s stands as it did once two people keep our side (FQ127)", (kind, ended, stands) =>
    scripted(async (world) => {
      const who = await two(world);
      const its = await lost(world, kind);
      if (ended === "refused") its.record(its.movement({ status: "failed", code: "REFUSED", effectiveAt: null }));
      await world.pass(3 * DAY);
      expect(await readBy(world, kind, its.id)).toMatchObject(stands);
      await world.tell(its.movement({ amount: its.movement().amount - 100, providerReference: "SIM-NUL-ANOTHER" }));
      await nextDay(world);
      expect(await readBy(world, kind, its.id)).toMatchObject({ trouble: "mismatch" });
      const [open] = (await differencesOf(world)).filter(({ settled }) => !settled);
      await correct(world, who, open?.id ?? "", "keep_ours");
      await world.pass(HOUR);
      expect(await readBy(world, kind, its.id)).toMatchObject(stands);
    })(),
  );
  it.each([
    ["a message", (world: PaymentWorld, movement: Movement) => world.tell(movement)],
    [
      "the statement of the day",
      async (world: PaymentWorld, movement: Movement) => {
        amend(world, today(world), (lines) => [...lines, lineFor(movement)]);
        await nextDay(world);
      },
    ],
  ])("as %s says: its sale is held, so no other pays it", (_, says) =>
    scripted(async (world) => {
      const { admin, shop, sale, id, look, sends, movement } = await payoutLost(world);
      await world.pass(3 * DAY);
      expect([sends(), await look()]).toMatchObject([2, CLOSED.payout]);
      const [, next] = await payoutsOf(world, shop);
      expect(next).toMatchObject({ state: "preparing", pays: [sale.order] });
      await says(world, movement());
      await world.work();
      expect(await heldBy(world, admin, sale.order)).toEqual(["partner_difference"]);
      await world.pass(DAY);
      expect(await payoutsOf(world, shop)).toMatchObject([
        { state: "refused", trouble: "mismatch" },
        { state: "dropped" },
      ]);
      expect(await differencesOf(world)).toMatchObject([{ movement: "payout", kind: "partner_only", settled: false }]);
      // Whoever scans the list reads what's wrong now, not how it was closed (F13).
      const read = await answered(world, admin, "getStudioPayout", `/v1/studio/payouts/${id}`);
      expect(read).toMatchObject({ state: "to_verify", trouble: "mismatch", no_trace: false });
    })(),
  );
});

describe("a decision that waits to know where a shop's money is (FQ128)", () => {
  it(
    "is applied once the payout is closed: the buyer has the money from the partner, and the shop owes nothing",
    trial(async (world) => {
      const admin = await operator(world, "admin");
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      const { id } = await onlyPayout(world, shop);
      // The partner is down as the operator sends, and an hour later still.
      world.script.payout = new PartnerUnreachable("it's down");
      await sendNow(world, admin, [id]);
      await ensureStatements(world);
      await world.pass(HOUR);
      const owner = await decided(world, { admin, shop, sale }, "given_back");
      // It's back, and never had that payout.
      world.script.payout = null;
      await world.pass(NEARLY + OVER);
      const mine = () => answered(world, sale.buyer, "getPaymentAttempt", `/v1/payment-attempts/${sale.payment.id}`);
      expect(await payoutsOf(world, shop)).toMatchObject([{ id, state: "refused", pays: [] }]);
      expect(sendsOf(world, await onlyPayout(world, shop))).toBe(1);
      await world.pass(HOUR);
      expect(await mine()).toMatchObject({ refunded_xof: 15_000 });
      const money = readAs("getBranchFinances", await ask(world, owner, "GET", `/v1/branches/${shop.branch}/finances`));
      expect(money).toMatchObject({ paid_out_xof: 0, to_return_xof: 0 });
      expect(await world.money(await world.payment(sale.order))).toEqual({});
    }),
  );
});
