// When a refund or a payout that the partner says it never had may be closed as one that failed (spec §16; T34, T39, T41,
// T42; F13, FQ128; docs/plans/stage-4-never-had.md): once its statements say so too, each day's from the one it first left
// on to the one after it last did, with nothing in them that may be it. Until then no other goes for the same money. One
// that it named a movement of, and has no trace of since, ends so as well. After each test, our books add up
// (./payment-world.ts; ./never-had.test.ts has the rest).
import { randomUUID } from "node:crypto";
import {
  ensureStatements,
  keepStatement,
  PartnerUnreachable,
  statementOf,
  type StatementLine,
} from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { randomId } from "../random.ts";
import { answered, ask, people, readAs, someone, type Json } from "./asks.ts";
import { correct, lineFor, two } from "./correction-world.ts";
import { CLOSED, decided, heldBy, KINDS, lost, payoutLost, refundLost, type Kind } from "./never-had-world.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, trialOn, type PaymentWorld } from "./payment-world.ts";
import { payoutsOf } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { amend, differencesOf, holdBack, lookNow, nextDay, onlyDifference, today } from "./statement-world.ts";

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
      expect(await readBy(world, kind, its.id)).toMatchObject({ goes_again: false });
      await correct(world, await two(world), (await onlyDifference(world)).id, "loss");
      expect(await readBy(world, kind, its.id)).toMatchObject({ goes_again: true });
      await world.pass(NEXT_QUESTION);
      expect(its.sends()).toBe(2);
    })(),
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
      expect(await readBy(world, "refund", id)).toMatchObject({ can_resend: true, never_had: true });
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

describe("one it named a movement of, and has no trace of since (T34, T41)", () => {
  const SAYS = {
    failed: { status: "failed", code: "REFUSED" },
    pending: { status: "pending", code: "IN_PROGRESS", effectiveAt: null },
  } as const;
  it.each(KINDS.flatMap((kind) => [[kind, "failed"] as const, [kind, "pending"] as const]))(
    "a %s it said was %s, and nothing more: it never goes again, and is closed two days after that word",
    (kind, said) =>
      scripted(async (world) => {
        const its = await lost(world, kind);
        await world.pass(30 * MINUTE);
        await world.tell(its.movement(SAYS[said]));
        await world.pass(2 * HOUR);
        expect([its.sends(), await its.look()]).toMatchObject([
          1,
          { state: "exception", trouble: "mismatch", asks: true },
        ]);
        await world.pass(45 * HOUR);
        expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
        await world.pass(9 * HOUR);
        expect([its.sends(), await its.look()]).toMatchObject([1, CLOSED[kind]]);
        expect(await readBy(world, kind, its.id)).toMatchObject({ never_had: true });
      })(),
  );
  it.each(KINDS)("a %s it names a day after it left isn't closed before two days from that word", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(DAY);
      await world.tell(its.movement(SAYS.pending));
      await world.pass(46 * HOUR);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
      await world.pass(9 * HOUR);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it.each(KINDS)("nor is a %s before the statement of the day after that word is here", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(DAY);
      await world.tell(its.movement(SAYS.pending));
      const comes = holdBack(world, today(world, 1));
      await world.pass(3 * DAY);
      expect(await its.look()).toMatchObject({ state: "exception", trouble: "mismatch" });
      comes();
      await lookNow(world);
      await world.pass(NEXT_QUESTION);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it(
    "of a payout closed already: its sale is held, then free again two days later",
    scripted(async (world) => {
      const { admin, shop, sale, look, movement } = await payoutLost(world);
      await world.pass(3 * DAY);
      expect(await look()).toMatchObject(CLOSED.payout);
      await world.tell(movement(SAYS.pending));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "refused", trouble: "mismatch", asks: true });
      expect(await heldBy(world, admin, sale.order)).toEqual(["partner_difference"]);
      await world.pass(3 * DAY);
      expect(await look()).toMatchObject(CLOSED.payout);
      expect((await payoutsOf(world, shop)).at(-1)).toMatchObject({ state: "preparing", pays: [sale.order] });
    }),
  );
  it(
    "of a refund closed already: no other is made in its place, until two days later",
    scripted(async (world) => {
      const { id, look, movement } = await refundLost(world);
      await world.pass(3 * DAY);
      expect(await readBy(world, "refund", id)).toMatchObject({ can_resend: true });
      await world.tell(movement(SAYS.pending));
      await world.pass(HOUR);
      expect(await look()).toMatchObject({ state: "exception", trouble: "mismatch", asks: true });
      expect(await readBy(world, "refund", id)).toMatchObject({ can_resend: false });
      await world.pass(3 * DAY);
      expect(await look()).toMatchObject(CLOSED.refund);
      expect(await readBy(world, "refund", id)).toMatchObject({ can_resend: true });
    }),
  );
});
