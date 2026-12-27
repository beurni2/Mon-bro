// The two days after which a refund or a payout that the partner says it never had is closed (T34, T41; F13;
// docs/plans/stage-4-never-had.md): when they begin, and what begins them again. Its money may then leave another way, so
// nothing the partner did meanwhile may go unseen: neither what it told us of, nor what it didn't answer. Each day's
// statement comes, and has nothing of it, unless the test says otherwise (./never-had-statements.test.ts has their part).
import { PartnerUnreachable, PartnerUnreadable, type Heard } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { appSql } from "../database.ts";
import { randomId } from "../random.ts";
import { answered, people } from "./asks.ts";
import { CLOSED, decided, KINDS, lost, payoutLost, pressed, type Kind, type Lost } from "./never-had-world.ts";
import { removeOrders } from "./orders.ts";
import { DAY, HOUR, MINUTE, SECOND, trialOn, type PaymentWorld } from "./payment-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";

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
const PENDING = { status: "pending", code: "IN_PROGRESS", effectiveAt: null } as const;
const FAILED = { status: "failed", code: "REFUSED", effectiveAt: null } as const;
const UNKNOWN = { status: "unknown", code: "A_NEW_CODE", effectiveAt: null } as const;
const another = () => `SIM-NUL-${randomId("mvt")}`;

/** Once a day went by, one is asked about every six hours: the answer to the next question. */
const nextAnswer = (world: PaymentWorld) => world.pass(6 * HOUR + MINUTE);
/** Nobody at the partner answers about `kind`, until what it gives is called: its statements still come. */
function down(world: PaymentWorld, kind: Kind, its: Lost): () => void {
  Object.assign(world.script, { [kind]: new PartnerUnreachable("it's down") });
  return () => {
    its.record();
  };
}
/** The same from its next sending on, which reaches nobody either. */
function silentOnceSent(world: PaymentWorld, kind: Kind, its: Lost): () => void {
  const sending = vi.spyOn(world.partner, kind === "refund" ? "requestRefund" : "submitPayout");
  sending.mockImplementation(() => {
    down(world, kind, its);
    return Promise.reject(new PartnerUnreachable("it's down"));
  });
  return () => {
    sending.mockRestore();
    its.record();
  };
}
/**
 * That one isn't closed on the answer it has just had, nor before two days from there, then is: as `still` until then.
 */
async function closesTwoDaysFrom(world: PaymentWorld, kind: Kind, its: Lost, still: object): Promise<void> {
  expect(await its.look()).toMatchObject(still);
  await world.pass(41 * HOUR);
  expect(await its.look()).toMatchObject(still);
  await world.pass(13 * HOUR);
  expect(await its.look()).toMatchObject(CLOSED[kind]);
}
const LOST_TRACE = { state: "exception", trouble: "mismatch", asks: true } as const;
const NOT_HAD = { state: "submitted", trouble: null, said: "not_received", asks: false } as const;

describe("they begin when its record last held money that may move (F13)", () => {
  it.each(KINDS)("of a %s under way for days, then turned down with no movement named", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      its.record(its.movement(PENDING));
      await world.pass(3 * DAY);
      Object.assign(world.script, { [kind]: { movements: [], declined: "REFUSED", raw: "a test's answer" } });
      await nextAnswer(world);
      expect(its.sends()).toBe(1);
      await closesTwoDaysFrom(world, kind, its, { ...LOST_TRACE, said: "failed" });
    })(),
  );
  it.each(KINDS)("of a %s whose movement another took the place of, under way too, which then failed", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      its.record(its.movement(PENDING));
      await world.pass(3 * DAY);
      const providerReference = another();
      its.record(its.movement({ ...PENDING, providerReference }));
      await nextAnswer(world);
      expect(await its.look()).toMatchObject({ state: "submitted", trouble: null, said: "pending" });
      its.record(its.movement({ ...FAILED, providerReference }));
      await nextAnswer(world);
      await closesTwoDaysFrom(world, kind, its, { ...LOST_TRACE, said: "failed" });
    })(),
  );
  it.each(
    KINDS.flatMap(
      (kind) =>
        [
          [kind, "under way for another sum", PENDING],
          [kind, "of another sum with a code nobody mapped", UNKNOWN],
        ] as const,
    ),
  )("of a %s %s: it's asked about on, and they begin once it has nothing", (kind, _, word) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      its.record(its.movement({ ...word, amount: its.movement().amount - 100 }));
      await world.pass(3 * DAY);
      expect(await its.look()).toMatchObject({ ...LOST_TRACE, said: word.status });
      its.record();
      await nextAnswer(world);
      await closesTwoDaysFrom(world, kind, its, { ...LOST_TRACE, said: "not_received" });
      expect(its.sends()).toBe(1);
    })(),
  );
  it(
    "so a decision that waits for a payout gives nothing back while its money may still reach the shop (FQ128)",
    scripted(async (world) => {
      const its = await payoutLost(world);
      its.record(its.movement(PENDING));
      await world.pass(5 * MINUTE);
      await decided(world, its, "given_back");
      const { buyer, payment } = its.sale;
      const back = async () =>
        (await answered(world, buyer, "getPaymentAttempt", `/v1/payment-attempts/${payment.id}`))["refunded_xof"];
      await world.pass(3 * DAY);
      const other = its.movement({ ...FAILED, providerReference: another() });
      its.record(other);
      await nextAnswer(world);
      expect([await its.look(), await back()]).toMatchObject([LOST_TRACE, 0]);
      // The first one was made after all: the shop has its money, and the buyer's comes from the shop, once.
      its.record(its.movement(), other);
      await nextAnswer(world);
      expect([await its.look(), await back()]).toMatchObject([{ state: "confirmed", pays: [its.sale.order] }, 0]);
      expect(world.askedBack).toEqual([]);
    }),
  );
});

describe("days without an answer aren't days without it (T41, F13)", () => {
  it.each(KINDS)("of a %s sent again to nobody: they begin with the first answer since", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      const answers = silentOnceSent(world, kind, its);
      await world.pass(3 * DAY);
      expect((await its.steps()).slice(-2)).toEqual(["sent", "no_answer"]);
      answers();
      await nextAnswer(world);
      await closesTwoDaysFrom(world, kind, its, NOT_HAD);
    })(),
  );
  it.each(KINDS)("of a %s that a message says has changed", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(30 * MINUTE);
      const answers = down(world, kind, its);
      await world.hint({ reference: its.movement().reference ?? "" }, kind);
      await world.pass(3 * DAY);
      answers();
      await nextAnswer(world);
      await closesTwoDaysFrom(world, kind, its, { ...LOST_TRACE, said: "not_received" });
    })(),
  );
  it.each(KINDS)("of a %s that left twice, which the partner said it didn't have before its silence", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(2 * HOUR);
      expect([its.sends(), await its.look()]).toMatchObject([2, NOT_HAD]);
      const answers = down(world, kind, its);
      await world.pass(3 * DAY);
      answers();
      await nextAnswer(world);
      await closesTwoDaysFrom(world, kind, its, NOT_HAD);
    })(),
  );
  // Asked every six hours: one question lost is twelve hours without a word of it, and two are eighteen.
  it.each(
    KINDS.flatMap(
      (kind) =>
        [
          [kind, "one", 7],
          [kind, "two in a row", 13],
        ] as const,
    ),
  )("of a %s, one question lost doesn't begin them again, and two in a row do: %s", (kind, lostOnes, hours) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(28 * HOUR);
      const answers = down(world, kind, its);
      await world.pass(hours * HOUR);
      answers();
      // Fifty-six hours after it left again.
      await world.pass((57 - 28 - hours) * HOUR);
      expect(await its.look()).toMatchObject(lostOnes === "one" ? CLOSED[kind] : NOT_HAD);
      await world.pass(2 * DAY);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  /** The worker's question waits for its answer: a person asks meanwhile, and hears first that its record has nothing. */
  const late = (world: PaymentWorld, kind: Kind, its: Lost, answer: Heard | PartnerUnreadable): void => {
    const question = vi.spyOn(world.partner, kind === "refund" ? "lookupRefund" : "lookupPayout");
    question.mockImplementationOnce(async () => {
      world.clock.advance(20 * SECOND);
      expect(await pressed(world, kind, its.id)).toMatchObject({ partner: { status: "not_received" } });
      if (answer instanceof PartnerUnreadable) throw answer;
      return answer;
    });
  };
  it.each(KINDS)("of a %s, an answer that comes late and that nobody can read begins them again", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(40 * HOUR);
      late(world, kind, its, new PartnerUnreadable("a refund or a payout", "a test's answer"));
      await nextAnswer(world);
      expect((await its.steps()).slice(-2)).toEqual(["answered not_received", "answered unknown"]);
      await closesTwoDaysFrom(world, kind, its, NOT_HAD);
    })(),
  );
  it.each(KINDS)("of a %s, one that comes late and has nothing of it changes nothing of them", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      await world.pass(40 * HOUR);
      late(world, kind, its, { movements: [], declined: null, raw: "a test's answer" });
      await nextAnswer(world);
      expect(await its.look()).toMatchObject(NOT_HAD);
      await world.pass(13 * HOUR);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
  it.each(KINDS)("a person's questions change nothing of them, for a %s", (kind) =>
    scripted(async (world) => {
      const its = await lost(world, kind);
      for (let day = 0; day < 2; day += 1) {
        await world.pass(23 * HOUR);
        await pressed(world, kind, its.id);
      }
      expect(await its.look()).toMatchObject(NOT_HAD);
      await world.pass(10 * HOUR);
      expect(await its.look()).toMatchObject(CLOSED[kind]);
    })(),
  );
});
