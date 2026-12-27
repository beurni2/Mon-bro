// When a refund or a payout that the partner says it never had may be closed as one that failed (spec §16; T34, T39, T41,
// T42; F13, FQ128; docs/plans/stage-4-never-had.md): once its record has had nothing of it for two days without a break,
// and its statements neither, each day's from the one it first left on to the one after those two days began, with nothing
// in them that may be it. Until then no other goes for the same money. One that the partner told us of, and has no trace of
// since, ends so as well. After each test, our books add up (./payment-world.ts; ./never-had.test.ts has the rest).
import { randomUUID } from "node:crypto";
import {
  ensureStatements,
  keepMessage,
  keepStatement,
  PartnerUnreachable,
  statementOf,
  type StatementLine,
} from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { appSql } from "../database.ts";
import { randomId } from "../random.ts";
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
} from "./never-had-world.ts";
import { removeOrders } from "./orders.ts";
import { operator, report } from "../support/money-cases.ts";
import { DAY, HOUR, MINUTE, paid, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import {
  HELD_FOR,
  onlyPayout,
  paidShop,
  payoutsOf,
  prepare,
  recordPayout,
  sendNow,
  sendsOf,
  sold,
} from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { amend, changes, differencesOf, holdBack, lookNow, nextDay, onlyDifference, today } from "./statement-world.ts";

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

/** The partner says only what the test does. */
const scripted = (body: (world: PaymentWorld) => Promise<void>) => trialOn(sql)(body, undefined, false);
/** The next question about one comes within six hours, once a day went by. */
const NEXT_QUESTION = 6 * HOUR + MINUTE;

/** Today's statement has `line` too. */
const alsoHas = (world: PaymentWorld, ...more: readonly StatementLine[]): void => {
  amend(world, today(world), (lines) => [...lines, ...more]);
};
/** What finance reads of one. */
const readBy = async (world: PaymentWorld, kind: Kind, id: string): Promise<Json> =>
  answered(
    world,
    await someone(world, "finance"),
    kind === "refund" ? "getStudioRefund" : "getStudioPayout",
    `/v1/studio/${kind}s/${id}`,
  );

describe("closed once the statements of its days have come without it, and not before (F13)", () => {
  it.each(
    KINDS.flatMap((kind) => [[kind, "it first left", 0] as const, [kind, "after the one it last left", 2] as const]),
  )("a %s waits for the statement of the day %s", (kind, _, day) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      const comes = holdBack(world, today(world, day));
      // Nobody can ask about it until the next day: it leaves again then.
      Object.assign(world.script, { [kind]: new PartnerUnreachable("it's down") });
      await nextDay(world);
      its.record();
      await world.pass(4 * DAY);
      expect([its.sends(), await its.look()]).toMatchObject([2, { state: "submitted", trouble: null }]);
      comes();
      await lookNow(world);
      await world.pass(NEXT_QUESTION);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it(
    "a payout an operator sent days before it left waits for the statements of the days after it did",
    scripted(async (world) => {
      const admin = await operator(world, "admin");
      const shop = await paidShop(world);
      const sale = await sold(world, shop);
      await world.pass(HELD_FOR);
      await prepare(world);
      recordPayout(world);
      await sendNow(world, admin, [(await onlyPayout(world, shop)).id]);
      await ensureStatements(world);
      // The worker is away.
      world.clock.advance(3 * DAY);
      await world.work();
      const payout = await onlyPayout(world, shop);
      expect([sendsOf(world, payout), payout.said]).toEqual([1, "not_received"]);
      // It never goes again.
      await report(world, sale.buyer, sale.payment.id, "defective");
      const comes = holdBack(world, today(world, 1));
      await world.pass(4 * DAY);
      expect(await onlyPayout(world, shop)).toMatchObject({ state: "submitted", trouble: null });
      comes();
      await lookNow(world);
      await world.pass(NEXT_QUESTION);
      expect(await onlyPayout(world, shop)).toMatchObject(CLOSED.payout);
    }),
  );
  it(
    "one that left soon after the account's first midnight waits for no day before it: there's none",
    scripted(async (world) => {
      // Five minutes into the day of the very first payment: an hour earlier, on the partner's clock, was another day.
      await world.pass(16 * HOUR + 5 * MINUTE);
      const its = await lost(world, "refund");
      await world.pass(4 * DAY);
      expect(await its.look()).toMatchObject(CLOSED.refund);
    }),
  );
  it.each(KINDS)("a %s isn't closed on its record's first word, come after days without an answer", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      its.record(its.movement({ status: "unknown", code: "A_NEW_CODE", effectiveAt: null }));
      await world.pass(3 * DAY);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "unknown_status" });
      its.record();
      await world.pass(NEXT_QUESTION);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
      await world.pass(41 * HOUR);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
      await world.pass(13 * HOUR);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it(
    "a refund waits until those statements have been compared",
    scripted(async (world) => {
      const { sends, look } = await refundLost(world);
      // One of the day before them, that nobody compares yet, has them wait for their turn.
      const day = today(world, -1);
      const before = statementOf({ day, opening: 0, closing: 0, lines: [], raw: `{"day":"${day}"}` });
      await world.sql.begin((tx) => keepStatement(tx, world.clock, world.partner, before));
      await world.sql`DELETE FROM app.job WHERE kind = 'statement.compare'`;
      await world.pass(3 * DAY);
      expect([sends(), await look()]).toMatchObject([2, { state: "submitted", trouble: null }]);
      await ensureStatements(world);
      await world.pass(NEXT_QUESTION);
      expect(await look()).toMatchObject(CLOSED.refund);
    }),
  );
  it.each(KINDS.flatMap((kind) => [[kind, "for its shop"] as const, [kind, "for no shop it names"] as const]))(
    "a %s waits until two people explain a movement without our reference, %s",
    (kind, whose) =>
      scripted(async (world) => {
        const its = await lost(world, kind);
        const line = lineFor(its.movement({ reference: null, providerReference: `SIM-NUL-${randomId("mvt")}` }));
        alsoHas(world, whose === "for its shop" ? line : { ...line, merchant: null });
        await world.pass(4 * DAY);
        expect([its.sends(), await its.look()]).toMatchObject([2, { state: "submitted", trouble: null }]);
        const stray = await onlyDifference(world);
        expect(stray).toMatchObject({ movement: kind, kind: "partner_only", settled: false });
        await correct(world, await two(world), stray.id, "loss");
        await world.pass(NEXT_QUESTION);
        expect(await its.look()).toMatchObject(CLOSED[kind]);
      })(),
  );
  it.each(KINDS)("a %s doesn't wait for one that the partner made for another shop", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      const movement = its.movement({ reference: null, providerReference: `SIM-NUL-${randomId("mvt")}` });
      alsoHas(world, { ...lineFor(movement), merchant: randomId("mer") });
      await world.pass(3 * DAY);
      expect(await differencesOf(world)).toMatchObject([{ movement: kind, kind: "partner_only", settled: false }]);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it(
    "a payout they have in two parts waits for a person",
    scripted(async (world) => {
      const { look, sale, movement } = await payoutLost(world);
      const line = lineFor(movement());
      alsoHas(world, { ...line, amount: 9_000 }, { ...line, amount: 6_000 });
      await world.pass(4 * DAY);
      expect(await look()).toMatchObject({ state: "submitted", pays: [sale.order] });
      expect(await differencesOf(world)).toMatchObject([{ movement: "payout", kind: "amount", settled: false }]);
    }),
  );
  it.each(KINDS)("nor does a %s go again while one of theirs may be it", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      // Nobody can ask about it until the next day; its statement comes all the same.
      Object.assign(world.script, { [kind]: new PartnerUnreachable("it's down") });
      alsoHas(world, lineFor(its.movement({ reference: null, providerReference: `SIM-NUL-${randomId("mvt")}` })));
      await nextDay(world);
      its.record();
      await world.pass(NEXT_QUESTION);
      expect([its.sends(), await its.look()]).toMatchObject([1, { state: "submitted", said: "not_received" }]);
      const { id } = await onlyDifference(world);
      expect(await readBy(world, kind, its.id)).toMatchObject({
        next_sending: "kept",
        ...(kind === "refund"
          ? { difference: { id, resolved: false } }
          : { kept_by: [{ reason: "partner_difference", followed_in: { id } }] }),
      });
      await correct(world, await two(world), id, "loss");
      expect(await readBy(world, kind, its.id)).toMatchObject({ next_sending: "again" });
      await world.pass(NEXT_QUESTION);
      expect(its.sends()).toBe(2);
    })(),
  );
  /** Today's statement has one of that `kind` that nothing here is about. */
  const unexplained = async (world: PaymentWorld, kind: Kind) => {
    // The day's books have a payment, so its statement is asked for.
    await paid(world);
    const before = world.movement({ reference: "" }, "", { kind, providerReference: `SIM-NUL-${randomId("mvt")}` });
    alsoHas(world, { ...lineFor(before), reference: null, merchant: null });
  };
  it.each(KINDS)("a %s doesn't wait for one of a day before it left, which nobody has explained yet", (kind) =>
    scripted(async (world) => {
      await unexplained(world, kind);
      await nextDay(world);
      expect(await onlyDifference(world)).toMatchObject({ movement: kind, kind: "partner_only", settled: false });
      // In the morning, once the day's payouts are prepared.
      await world.pass(8 * HOUR);
      const its = await lost(world, kind);
      await world.pass(MINUTE);
      expect(await readBy(world, kind, its.id)).toMatchObject({ next_sending: "again" });
      await world.pass(4 * DAY);
      expect([its.sends(), await its.look()]).toMatchObject([2, CLOSED[kind]]);
      expect(await onlyDifference(world)).toMatchObject({ settled: false });
    })(),
  );
  it(
    "one that left soon after midnight does wait for one of the day before: the partner's clock isn't ours",
    scripted(async (world) => {
      await unexplained(world, "refund");
      await ensureStatements(world);
      // Twenty minutes into the next day.
      await world.pass(16 * HOUR + 20 * MINUTE);
      const { id } = await onlyDifference(world);
      const its = await lost(world, "refund");
      await world.pass(MINUTE);
      expect(await readBy(world, "refund", its.id)).toMatchObject({ next_sending: "kept", difference: { id } });
    }),
  );
  it.each([
    ["has it: it's paid, whatever the partner's record says", 15_000, "confirmed"],
    ["has it for another sum: a person looks at both", 14_000, "exception"],
  ] as const)("a payout whose day's statement %s, and no other pays its sale", (_, amount, state) =>
    scripted(async (world) => {
      const { shop, sale, look, movement } = await payoutLost(world);
      alsoHas(world, lineFor(movement({ amount })));
      await world.pass(4 * DAY);
      expect(await look()).toMatchObject({ state, pays: [sale.order] });
      expect(await payoutsOf(world, shop)).toHaveLength(1);
    })(),
  );
});

describe("nothing goes in its place meanwhile (T39, T42; FQ128)", () => {
  it(
    "a refund isn't made again while the statement of its day is missing",
    scripted(async (world) => {
      const { id } = await refundLost(world);
      const comes = holdBack(world, today(world));
      await world.pass(4 * DAY);
      const page = await readBy(world, "refund", id);
      const again = await ask(
        world,
        await someone(world, "finance"),
        "POST",
        `/v1/studio/refunds/${id}/relaunches`,
        { reason: "Le partenaire dit n'avoir jamais reçu la demande." },
        { "idempotency-key": randomUUID(), "if-match": `"${String(page["version"])}"` },
      );
      expect([page["can_resend"], again.statusCode]).toEqual([false, 409]);
      comes();
      await lookNow(world);
      await world.pass(NEXT_QUESTION);
      expect(await readBy(world, "refund", id)).toMatchObject({ can_resend: true, no_trace: true });
    }),
  );
  it(
    "a decision waits, then finds that the shop was paid: the buyer's money comes from the shop, not from another's sale",
    scripted(async (world) => {
      const its = await payoutLost(world);
      const { shop, sale, look, movement } = its;
      alsoHas(world, lineFor(movement()));
      const comes = holdBack(world, today(world));
      await world.pass(5 * MINUTE);
      const owner = await decided(world, its, "given_back");
      await world.pass(4 * DAY);
      const back = async () =>
        (await answered(world, sale.buyer, "getPaymentAttempt", `/v1/payment-attempts/${sale.payment.id}`))[
          "refunded_xof"
        ];
      const owed = async () =>
        readAs("getBranchFinances", await ask(world, owner, "GET", `/v1/branches/${shop.branch}/finances`))[
          "to_return_xof"
        ];
      expect([await back(), await owed()]).toEqual([0, 0]);
      expect(await look()).toMatchObject({ state: "submitted", pays: [sale.order] });
      comes();
      await lookNow(world);
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "confirmed" });
      expect([await back(), await owed()]).toEqual([0, 15_000]);
    }),
  );
});

describe("one it told us of, and has no trace of since (T34, T41)", () => {
  const PENDING = { status: "pending", code: "IN_PROGRESS", effectiveAt: null } as const;
  const FAILED = { status: "failed", code: "REFUSED", effectiveAt: null } as const;
  const UNKNOWN = { status: "unknown", code: "A_NEW_CODE", effectiveAt: null } as const;
  /** What its record may have of one that isn't over. */
  const NOT_OVER = [
    ["under way", PENDING],
    ["with a code nobody mapped", UNKNOWN],
  ] as const;
  /** How it told us. The message that says only that something changed names no movement: its record would say what. */
  const WORDS = {
    "its message says it refused": (world, _, its) => world.tell(its.movement(FAILED)),
    "its message says is under way": (world, _, its) => world.tell(its.movement(PENDING)),
    "its message says has changed": (world, kind, { movement }) =>
      world.hint({ reference: movement().reference ?? "" }, kind),
    "its record had under way": async (world, kind, its) => {
      its.record(its.movement(PENDING));
      world.clock.advance(20 * SECOND);
      await pressed(world, kind, its.id);
      its.record();
    },
  } as const satisfies Record<string, (world: PaymentWorld, kind: Kind, its: Lost) => Promise<unknown>>;
  type Told = keyof typeof WORDS;
  const each = (words: readonly Told[]) => KINDS.flatMap((kind) => words.map((word) => [kind, word] as const));
  /** Those that say nothing of how it ended. */
  const OPEN = [
    "its message says is under way",
    "its message says has changed",
    "its record had under way",
  ] as const satisfies readonly Told[];

  it.each(each(["its message says it refused", ...OPEN]))(
    "a %s that %s, and nothing more: it never goes again, and is closed two days after that word",
    (kind, word) =>
      scripted(async (world) => {
        const its = await lost(world, kind);
        await world.pass(30 * MINUTE);
        await WORDS[word](world, kind, its);
        await world.pass(2 * HOUR);
        expect([its.sends(), await its.look()]).toMatchObject([
          1,
          { state: "exception", trouble: "mismatch", asks: true },
        ]);
        expect(await readBy(world, kind, its.id)).toMatchObject({
          ...{ state: "to_verify", trouble: "mismatch" },
          ...{ no_trace: true, next_sending: "none" },
        });
        await world.pass(45 * HOUR);
        expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
        await world.pass(9 * HOUR);
        expect([its.sends(), await its.look()]).toMatchObject([1, CLOSED[kind]]);
        // It ends by that word: it refused it, or nothing says what became of it.
        expect(await readBy(world, kind, its.id)).toMatchObject({ no_trace: word !== "its message says it refused" });
      })(),
  );
  it.each(KINDS)("so it is of a %s, whatever code nobody could read came between the two", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.tell(its.movement(FAILED));
      its.record(its.movement(UNKNOWN));
      await world.pass(HOUR);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "unknown_status" });
      its.record();
      await world.pass(3 * DAY);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
      expect(await readBy(world, kind, its.id)).toMatchObject({ no_trace: false });
    })(),
  );
  it.each(KINDS)("a %s it told us of a moment ago isn't said to leave again, before its record had the time", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.tell(its.movement(PENDING));
      await world.pass(0);
      world.clock.advance(20 * SECOND);
      const read = await pressed(world, kind, its.id);
      const told = (read["history"] as Json[]).filter((step) => step["kind"] === "heard");
      expect(told).toMatchObject([{ said: "pending" }]);
      expect(read).toMatchObject({ partner: { status: "not_received" }, no_trace: false });
      expect(read).not.toHaveProperty("next_sending");
    })(),
  );
  it.each(KINDS)("a %s that one of their statement's may be isn't closed, and a person is shown which", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.tell(its.movement(PENDING));
      alsoHas(world, lineFor(its.movement({ reference: null, providerReference: `SIM-NUL-${randomId("mvt")}` })));
      await world.pass(4 * DAY);
      const { id } = await onlyDifference(world);
      expect(await readBy(world, kind, its.id)).toMatchObject({
        ...{ trouble: "mismatch", no_trace: true, next_sending: "none" },
        ...(kind === "refund"
          ? { difference: { id, resolved: false } }
          : { kept_by: [{ reason: "partner_difference", followed_in: { id } }] }),
      });
    })(),
  );
  it.each(KINDS)("a %s that their statement has for another sum isn't said to have no trace", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.tell(its.movement(PENDING));
      const line = lineFor(its.movement());
      alsoHas(world, { ...line, amount: line.amount - 100 });
      await world.pass(4 * DAY);
      const { id } = await onlyDifference(world);
      const read = await readBy(world, kind, its.id);
      expect(read).toMatchObject({ trouble: "mismatch", no_trace: false, difference: { id, resolved: false } });
      expect(read).not.toHaveProperty("next_sending");
    })(),
  );
  it.each(KINDS)("nor is a %s that it said was done, then wasn't: it isn't closed by itself", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      const amount = its.movement().amount - 100;
      await world.tell(its.movement({ amount }));
      await world.pass(HOUR);
      await world.tell(its.movement({ ...FAILED, amount }));
      await world.pass(4 * DAY);
      expect([await its.look(), await onlyDifference(world)]).toMatchObject([
        { state: "exception", trouble: "mismatch", said: "not_received" },
        { settled: true },
      ]);
      const read = await readBy(world, kind, its.id);
      expect(read).toMatchObject({ trouble: "mismatch", no_trace: false });
      expect(read).not.toHaveProperty("next_sending");
    })(),
  );
  it.each(KINDS)("so it stays of a %s it refused, when a late message says that it was under way (F04)", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.tell(its.movement(FAILED));
      await world.pass(3 * DAY);
      await world.tell(its.movement(PENDING));
      await world.pass(HOUR);
      expect(await its.look()).toMatchObject({ ...CLOSED[kind], said: "not_received" });
      expect(await readBy(world, kind, its.id)).toMatchObject({ no_trace: false });
    })(),
  );
  it.each(KINDS.flatMap((kind) => NOT_OVER.map(([name, word]) => [kind, name, word] as const)))(
    "and once a person's question finds such a %s %s, it's asked about again until it ends",
    (kind, _, word) =>
      scripted(async (world) => {
        const its = await lost(world, kind);
        const amount = its.movement().amount - 100;
        await world.tell(its.movement({ amount }));
        await world.pass(HOUR);
        await world.tell(its.movement({ ...FAILED, amount }));
        await world.pass(DAY);
        // Nothing more is asked of it: a person looks.
        expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch", asks: false });
        its.record(its.movement(word));
        await pressed(world, kind, its.id);
        its.record(its.movement());
        await world.pass(HOUR);
        expect(await its.look()).toMatchObject({ state: "confirmed" });
      })(),
  );
  it.each(KINDS)(
    "so it is of such a %s when a message says it's under way, before the answer to that question",
    (kind) =>
      scripted(async (world) => {
        const its = await lost(world, kind);
        const amount = its.movement().amount - 100;
        await world.tell(its.movement({ amount }));
        await world.pass(HOUR);
        await world.tell(its.movement({ ...FAILED, amount }));
        await world.pass(DAY);
        const question = vi.spyOn(world.partner, kind === "refund" ? "lookupRefund" : "lookupPayout");
        question.mockImplementationOnce(async () => {
          await world.tell(its.movement({ ...PENDING, amount }));
          await world.work();
          return { movements: [its.movement(PENDING)], declined: null, raw: "a test's answer" };
        });
        await pressed(world, kind, its.id);
        its.record(its.movement());
        await world.pass(HOUR);
        expect(await its.look()).toMatchObject({ state: "confirmed" });
      })(),
  );
  it(
    "and by the code of that word: of a payout, that it can't pay that account",
    scripted(async (world) => {
      const { admin, sale, id, look, movement } = await payoutLost(world);
      await world.pass(30 * MINUTE);
      // As an adapter reads it: the simulated partner's messages never give that code.
      const failed = movement({ ...FAILED, code: "ACCOUNT_CLOSED" });
      const event = { id: `evt-${randomId("msg")}`, movement: failed, about: null, raw: "a test's message" };
      await world.sql.begin((tx) =>
        keepMessage(tx, world.partner, event, new TextEncoder().encode(event.raw), world.now()),
      );
      await world.pass(3 * DAY);
      expect(await look()).toMatchObject({ ...CLOSED.payout, refusal: "account" });
      expect(await readBy(world, "payout", id)).toMatchObject({ refusal: "account", no_trace: false });
      expect(await heldBy(world, admin, sale.order)).toEqual(["account_not_verified"]);
    }),
  );
  it.each(each(OPEN))("a %s that %s a day after it left isn't closed before two days from that word", (kind, word) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(DAY);
      await WORDS[word](world, kind, its);
      await world.pass(46 * HOUR);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
      await world.pass(9 * HOUR);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it.each(each(OPEN))("nor is a %s that %s before the statement of the day after that word is here", (kind, word) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(DAY);
      await WORDS[word](world, kind, its);
      const comes = holdBack(world, today(world, 1));
      await world.pass(3 * DAY);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
      comes();
      await lookNow(world);
      await world.pass(NEXT_QUESTION);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it.each(KINDS)("a %s its record had under way for days: they run from its first answer without it", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      its.record(its.movement(PENDING));
      await world.pass(3 * DAY);
      expect(await its.look()).toMatchObject({ state: "submitted", trouble: null });
      const comes = holdBack(world, today(world, 1));
      its.record();
      await world.pass(NEXT_QUESTION);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch", asks: true });
      await world.pass(41 * HOUR);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
      // Two days went by, and the statement of the day after isn't here.
      await world.pass(3 * DAY);
      expect([its.sends(), await its.look()]).toMatchObject([1, { state: "exception", trouble: "mismatch" }]);
      comes();
      await lookNow(world);
      await world.pass(NEXT_QUESTION);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it.each(KINDS)("so they do of a %s whose movement another took the place of, which failed", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      its.record(its.movement(PENDING));
      await world.pass(3 * DAY);
      its.record(its.movement({ ...FAILED, providerReference: `SIM-NUL-${randomId("mvt")}` }));
      await world.pass(NEXT_QUESTION);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch", asks: true });
      await world.pass(41 * HOUR);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
      await world.pass(13 * HOUR);
      expect([its.sends(), await its.look()]).toMatchObject([1, CLOSED[kind]]);
    })(),
  );
  it.each(KINDS)("and of a %s closed already, that it then had under way for days", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(3 * DAY);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
      its.record(its.movement(PENDING));
      await world.tell(its.movement(PENDING));
      await world.pass(3 * DAY);
      // Under way again, a refund is late; a payout was over.
      const under = await readBy(world, kind, its.id);
      expect(under).toMatchObject({ trouble: kind === "refund" ? "late" : "mismatch", no_trace: false });
      expect(under).not.toHaveProperty("next_sending");
      its.record();
      await world.pass(NEXT_QUESTION);
      expect(await its.look()).toMatchObject({ trouble: "mismatch", asks: true });
      expect(await readBy(world, kind, its.id)).toMatchObject({
        ...{ state: "to_verify", trouble: "mismatch" },
        ...{ no_trace: true, next_sending: "none" },
      });
      await world.pass(41 * HOUR);
      expect(await its.look()).toMatchObject({ trouble: "mismatch", asks: true });
      await world.pass(13 * HOUR);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it.each(KINDS)(
    "a %s it turned down as it was asked stays refused when a message then says that it has changed",
    (kind) =>
      scripted(async (world) => {
        const its = await lost(world, kind);
        // Its answer to the second sending, which names no movement.
        const declines = () => Promise.resolve({ movements: [], declined: "REFUSED", raw: "a test's answer" });
        Object.assign(world.partner, { [kind === "refund" ? "requestRefund" : "submitPayout"]: declines });
        await world.pass(HOUR);
        expect(await its.look()).toMatchObject(CLOSED[kind]);
        expect(await its.steps()).toContain("answered failed");
        await WORDS["its message says has changed"](world, kind, its);
        await world.pass(HOUR);
        expect(await its.look()).toMatchObject({ ...CLOSED[kind], said: "not_received" });
        expect(await readBy(world, kind, its.id)).toMatchObject({ no_trace: false });
      })(),
  );
  it(
    "of a payout closed already: its sale is held, then free again two days later",
    scripted(async (world) => {
      const { admin, shop, sale, look, movement } = await payoutLost(world);
      await world.pass(3 * DAY);
      expect(await look()).toMatchObject(CLOSED.payout);
      await world.tell(movement(PENDING));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "refused", trouble: "mismatch", asks: true });
      expect(await heldBy(world, admin, sale.order)).toEqual(["partner_difference"]);
      await world.pass(3 * DAY);
      expect(await look()).toMatchObject(CLOSED.payout);
      expect((await payoutsOf(world, shop)).at(-1)).toMatchObject({ state: "preparing", pays: [sale.order] });
    }),
  );
  it.each(KINDS)("of a %s closed already, two days after the last message that says it's under way", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(3 * DAY);
      await world.tell(its.movement(PENDING));
      await world.pass(HOUR);
      await world.tell(its.movement(FAILED));
      await world.pass(46 * HOUR);
      expect(await its.look()).toMatchObject({ trouble: "mismatch", asks: true });
      await world.tell(its.movement(PENDING));
      await world.pass(46 * HOUR);
      expect(await its.look()).toMatchObject({ trouble: "mismatch", asks: true });
      await world.pass(9 * HOUR);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it(
    "of a refund closed already: no other is made in its place, until two days later",
    scripted(async (world) => {
      const { id, look, movement } = await refundLost(world);
      await world.pass(3 * DAY);
      expect(await readBy(world, "refund", id)).toMatchObject({ can_resend: true });
      await world.tell(movement(PENDING));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "exception", trouble: "mismatch", asks: true });
      expect(await readBy(world, "refund", id)).toMatchObject({ can_resend: false });
      await world.pass(3 * DAY);
      expect(await look()).toMatchObject(CLOSED.refund);
      expect(await readBy(world, "refund", id)).toMatchObject({ can_resend: true });
    }),
  );
  it.each(NOT_OVER)("of a payout closed already, that it then has %s: it's asked about until it has ended", (_, word) =>
    scripted(async (world) => {
      const { shop, sale, look, movement, record } = await payoutLost(world);
      await world.pass(3 * DAY);
      record(movement(word));
      await world.tell(movement(word));
      await world.pass(3 * DAY);
      expect(await look()).toMatchObject({ state: "refused", trouble: "mismatch", asks: true });
      record(movement(FAILED));
      await world.pass(DAY);
      expect(await look()).toMatchObject(CLOSED.payout);
      expect((await payoutsOf(world, shop)).at(-1)).toMatchObject({ state: "preparing", pays: [sale.order] });
    })(),
  );
  it(
    "and so it is when a person's question finds it so",
    scripted(async (world) => {
      const { id, look, movement, record } = await payoutLost(world);
      await world.pass(3 * DAY);
      record(movement());
      await world.tell(movement());
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "refused", trouble: "mismatch", asks: false });
      record(movement(PENDING));
      await pressed(world, "payout", id);
      expect(await look()).toMatchObject({ trouble: "mismatch", asks: true });
      record(movement());
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ trouble: "mismatch", asks: false });
    }),
  );
});

describe("money that left with no line on any statement may be it (T34, T40; docs/plans/stage-4-off-statement.md)", () => {
  /** What finance reads of one that this difference keeps from going on. */
  const keptBy = (kind: Kind, id: string) =>
    kind === "refund"
      ? { difference: { id, resolved: false } }
      : { kept_by: [{ reason: "partner_difference", followed_in: { id } }] };

  it.each(KINDS)("a %s doesn't go again while it may, then does once two people said what left", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      // Nobody can ask about it for two days, the second of which begins with that much less.
      Object.assign(world.script, { [kind]: new PartnerUnreachable("it's down") });
      changes(world, today(world, 1), -its.movement().amount);
      await nextDay(world);
      await nextDay(world);
      its.record();
      await world.pass(NEXT_QUESTION);
      expect([its.sends(), await its.look()]).toMatchObject([1, { state: "submitted", said: "not_received" }]);
      const { id, movement } = await onlyDifference(world);
      expect(movement).toBe("off_statement");
      expect(await readBy(world, kind, its.id)).toMatchObject({ next_sending: "kept", ...keptBy(kind, id) });
      await correct(world, await two(world), id, "loss");
      expect(await readBy(world, kind, its.id)).toMatchObject({ next_sending: "again" });
      await world.pass(NEXT_QUESTION);
      expect(its.sends()).toBe(2);
    })(),
  );
  // It's all that moved that night: its money may be among others', which came in or left.
  it.each(
    KINDS.flatMap((kind) => [
      [kind, "its very sum left", (amount: number) => -amount, "partner_fee"] as const,
      [kind, "more than its sum left", (amount: number) => -amount - 2_000, "partner_fee"] as const,
      [kind, "less than its sum left", (amount: number) => 2_000 - amount, "loss"] as const,
      [kind, "more came in than left", () => 2_000, "keep_ours"] as const,
    ]),
  )("nor is a %s closed while it may: %s that night", (kind, _, xof, end) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      changes(world, today(world, 1), xof(its.movement().amount));
      await world.pass(4 * DAY);
      expect([its.sends(), await its.look()]).toMatchObject([2, { state: "submitted", trouble: null }]);
      const { id, movement } = await onlyDifference(world);
      expect(movement).toBe("off_statement");
      expect(await readBy(world, kind, its.id)).toMatchObject(keptBy(kind, id));
      await correct(world, await two(world), id, end);
      await world.pass(NEXT_QUESTION);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it.each(KINDS)("nor when as much came in since: that may be somebody else's, and two people settle both", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      const { amount } = its.movement();
      changes(world, today(world, 1), -amount);
      changes(world, today(world, 2), amount);
      await world.pass(5 * DAY);
      const seen = async () => [its.sends(), await its.look()];
      expect(await seen()).toMatchObject([2, { state: "submitted", trouble: null }]);
      const who = await two(world);
      const both = await differencesOf(world);
      expect(both.map(({ movement, settled }) => [movement, settled])).toEqual([
        ["off_statement", false],
        ["off_statement", false],
      ]);
      for (const { id } of both) {
        expect(await seen()).toMatchObject([2, { state: "submitted", trouble: null }]);
        await correct(world, who, id, "keep_ours");
        await world.pass(NEXT_QUESTION);
      }
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it.each(KINDS)("a %s doesn't wait for what the day it first left began with, before it did", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      changes(world, today(world), -its.movement().amount);
      await world.pass(4 * DAY);
      expect(await onlyDifference(world)).toMatchObject({ movement: "off_statement", settled: false });
      expect([its.sends(), await its.look()]).toMatchObject([2, CLOSED[kind]]);
    })(),
  );
  it.each([
    ["with every statement", false],
    ["while the statement of the day before misses, which would say how that one should have begun", true],
  ])(
    "one that left soon after midnight waits for what that day began without, %s: the partner's clock isn't ours",
    (_, misses) =>
      scripted(async (world) => {
        await paid(world);
        await ensureStatements(world);
        const comes = holdBack(world, today(world));
        if (!misses) comes();
        // Twenty minutes into the next day.
        await world.pass(16 * HOUR + 20 * MINUTE);
        const its = await lost(world, "refund");
        changes(world, today(world), -its.movement().amount);
        await world.pass(4 * DAY);
        expect([its.sends(), await its.look()]).toMatchObject([2, { state: "submitted", trouble: null }]);
        if (misses) {
          expect(await differencesOf(world)).toEqual([]);
          comes();
          await lookNow(world);
          await world.pass(NEXT_QUESTION);
          expect(await its.look()).toMatchObject({ state: "submitted", trouble: null });
        }
        const { id } = await onlyDifference(world);
        expect(await readBy(world, "refund", its.id)).toMatchObject(keptBy("refund", id));
      })(),
  );
});
