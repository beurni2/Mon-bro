// Spec §33's measures of the money (the contract's getStudioMoneyHealth; S09 to S12; T1, T6, T9, T17, T34, T38, T44, T55):
// how many of each wait and since when, against what a test made of them and what each page's own list says. Every answer
// is checked against the contract. The matrix's roles are ../privacy/matrix.ts.
import { buildApp } from "@monbro/api";
import { fakeEmbedding, fakeLanguage, fakeSpeech, PartnerUnreachable, type PartnerAdapter } from "@monbro/api/testing";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { appSql } from "../database.ts";
import { report } from "../support/money-cases.ts";
import { owing } from "../support/paid-cases.ts";
import { answered, people, someone, type Json } from "./asks.ts";
import { correct } from "./correction-world.ts";
import { removeOrders } from "./orders.ts";
import { asked, DAY, HOUR, MINUTE, paid, trialOn, type PaymentWorld } from "./payment-world.ts";
import { onlyPayout, paidShop, payoutMovement, prepare, recordPayout, sendNow, sold } from "./payout-world.ts";
import { dropBooks, newBooks } from "./simulated-books.ts";
import { lookNow, nextDay, onlyDifference, today } from "./statement-world.ts";

const sql = appSql(8);
// They count everything there is: what another file left would be in them, and each test starts its clock again.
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
const at = (world: PaymentWorld, ms = 0) => new Date(Number(world.now().epochMicroseconds / 1000n) + ms).toISOString();
const measured = (world: PaymentWorld, who: string) =>
  answered(world, who, "getStudioMoneyHealth", "/v1/studio/money-health");
/** Every item of a page of Studio's, which all fit in one. */
async function listed(world: PaymentWorld, who: string, operation: string, path: string): Promise<Json[]> {
  const page = await answered(world, who, operation, `${path}${path.includes("?") ? "&" : "?"}limit=100`);
  expect(page).not.toHaveProperty("next_cursor");
  return page["items"] as Json[];
}
/** Nothing waits: every count at none, and so nothing that's the oldest. */
const NOTHING = {
  ...{ simulated: true, unresolved_payments: 0, waiting_messages: 0, open_refunds: 0, payouts_to_send: 0 },
  ...{ unanswered_payouts: 0, payouts_to_check: 0, held_sales: 0, open_differences: 0, missing_statements: 0 },
  unread_messages: 0,
};

describe("the money's measures (getStudioMoneyHealth; spec §33)", () => {
  it(
    "say that nothing waits before any payment, and once everything went well, with the last statement",
    trial(async (world) => {
      const admin = await someone(world, "admin");
      expect(await measured(world, admin)).toEqual({ ...NOTHING, server_time: at(world) });
      const shop = await paidShop(world);
      await sold(world, shop);
      const day = today(world);
      await nextDay(world);
      const its = await measured(world, admin);
      expect(its).toEqual({ ...NOTHING, last_statement: its["last_statement"], server_time: at(world) });
      expect(its["last_statement"]).toEqual(
        (await listed(world, admin, "listStudioStatements", "/v1/studio/statements"))[0],
      );
      expect(its["last_statement"]).toMatchObject({ day, state: "agrees", lines: 1, open_differences: 0 });
      const next = today(world);
      await nextDay(world);
      expect((await measured(world, admin))["last_statement"]).toMatchObject({ day: next, lines: 0 });
    }),
  );
  it(
    "count each payment that isn't settled, asked for or not, the first started or taken being the oldest",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const first = await asked(world);
      const startedAt = at(world);
      world.clock.advance(MINUTE);
      const second = await asked(world);
      const waits = { unresolved_payments: 2, oldest_unresolved_payment: { reference: first.payment.reference } };
      expect(await measured(world, finance)).toMatchObject({
        ...waits,
        oldest_unresolved_payment: { id: first.payment.id, since: startedAt },
      });
      // Ten minutes later it reads « À vérifier », and still waits.
      world.clock.advance(11 * MINUTE);
      expect(await measured(world, finance)).toMatchObject(waits);
      expect(await listed(world, finance, "listStudioPaymentsToCheck", "/v1/studio/payments-to-check")).toHaveLength(2);
      // The first is paid. Another was taken before the second was started, for nobody here.
      await world.tell(first.say());
      const takenAt = world.now().epochMicroseconds - BigInt(11 * MINUTE + 30_000) * 1000n;
      await world.tell(second.say({ providerReference: "SIM-N-1", reference: "NOBO-DY12", effectiveAt: takenAt }));
      await world.work();
      const [unasked] = await world.payments(null);
      expect(await measured(world, finance)).toMatchObject({
        unresolved_payments: 2,
        oldest_unresolved_payment: {
          id: unasked?.id,
          reference: unasked?.reference,
          since: at(world, -(11 * MINUTE + 30_000)),
        },
      });
    }),
  );
  it(
    "count a second debit of another sum since it was taken, not since we heard of it",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { order, say } = await asked(world);
      await world.tell(say());
      await world.work();
      const takenAt = world.now().epochMicroseconds;
      const since = at(world);
      const again = say({ providerReference: "SIM-PAY-SECOND", amount: 14_000, effectiveAt: takenAt });
      world.record(say(), again);
      world.clock.advance(5 * MINUTE);
      await world.tell(again);
      await world.work();
      const repeat = (await world.payments(order))[1];
      expect(repeat).toMatchObject({ state: "to_verify", trouble: "wrong_amount" });
      const its = await measured(world, finance);
      expect(its["unresolved_payments"]).toBe(1);
      expect(its["oldest_unresolved_payment"]).toEqual({ id: repeat?.id, reference: repeat?.reference, since });
    }),
  );
  it(
    "count the partner's messages until they're handled, whatever comes of them",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { say } = await asked(world);
      const cameAt = at(world);
      await world.tell(say());
      world.clock.advance(MINUTE);
      await world.send({ kind: "something else" });
      expect(await measured(world, finance)).toMatchObject({ waiting_messages: 2, oldest_waiting_message_at: cameAt });
      await world.work();
      const after = await measured(world, finance);
      expect(after).toMatchObject({ waiting_messages: 0, unresolved_payments: 0 });
      expect(after).not.toHaveProperty("oldest_waiting_message_at");
      expect(after).not.toHaveProperty("oldest_unresolved_payment");
    }),
  );
  it(
    "count the messages nobody understood, for thirty days, and not one that a payment or a difference has (T56)",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      const { payment, say } = await asked(world);
      expect(await measured(world, finance)).toMatchObject({ unread_messages: 0 });
      // It names one of our payments: the partner is asked about it. And money nobody asked for has its difference.
      await world.send({ kind: "collection", client_reference: payment.reference, amount: "15 000" });
      const nobody = { ...say(), reference: "AAAA-BBBB" };
      await world.tell({ ...nobody, kind: "payout", providerReference: "SIM-NOBODY" });
      // Nor one of money that hasn't moved.
      await world.tell({
        ...nobody,
        kind: "payout",
        status: "failed",
        effectiveAt: null,
        providerReference: "SIM-NOBODY-2",
      });
      await world.tell({
        ...nobody,
        kind: "refund",
        status: "pending",
        effectiveAt: null,
        providerReference: "SIM-NOBODY-3",
      });
      await world.work();
      const none = await measured(world, finance);
      expect(none).toMatchObject({ unread_messages: 0, open_differences: 1 });
      expect(none).not.toHaveProperty("last_unread_message_at");

      // One it can't read, one whose code nobody knows, one in another currency: only the partner can say.
      await world.send({ kind: "chargeback", transaction: "SIM-BACK" });
      await world.tell({ ...nobody, status: "unknown", providerReference: "SIM-NOBODY-4" });
      await world.tell({ ...nobody, kind: "refund", currency: "EUR", providerReference: "SIM-NOBODY-5" });
      world.clock.advance(MINUTE);
      const lastAt = at(world);
      await world.send({ kind: "collection", client_reference: "CCCC-DDDD", amount: "15 000" });
      // Waiting for its turn, it isn't said twice.
      expect(await measured(world, finance)).toMatchObject({ waiting_messages: 4, unread_messages: 0 });
      await world.work();
      const all = { waiting_messages: 0, unread_messages: 4, last_unread_message_at: lastAt };
      expect(await measured(world, finance)).toMatchObject(all);
      expect(
        world.logs.filter((line) => line.includes('"outcome":"unread"')).map((line) => line.includes('"level":40')),
      ).toEqual(Array(7).fill(true));

      world.clock.advance(30 * DAY - MINUTE);
      expect(await measured(world, finance)).toMatchObject({ unread_messages: 1, last_unread_message_at: lastAt });
      world.clock.advance(MINUTE);
      expect(await measured(world, finance)).toMatchObject({ unread_messages: 0 });
    }),
  );
  it(
    "count each refund the partner hasn't confirmed, but those that wait for their shop's money (T38)",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { refund, repay } = await owing(world);
      const waiting = await refund();
      expect(waiting).toMatchObject({ state: "due" });
      const none = await measured(world, finance);
      expect(none["open_refunds"]).toBe(0);
      expect(none).not.toHaveProperty("oldest_open_refund");

      world.holdRefunds();
      const later = await paid(world);
      await later.end("seller_cancelled");
      const [due] = await world.refunds(later.payment.debit ?? "");
      const since = at(world);
      await world.pass(MINUTE);
      expect(await measured(world, finance)).toMatchObject({
        open_refunds: 1,
        oldest_open_refund: { id: due?.id, reference: due?.reference, since },
      });
      // Its shop gave it back: it's to be sent, and it was owed first.
      await repay(15_000);
      const [owed] = await world.sql<
        [{ since: Date }]
      >`SELECT owed_since AS since FROM app.refund WHERE id = ${waiting.id}`;
      expect(await measured(world, finance)).toMatchObject({
        open_refunds: 2,
        oldest_open_refund: { id: waiting.id, since: owed.since.toISOString() },
      });
      world.script.refund = null;
      await world.pass(DAY);
      const over = await measured(world, finance);
      expect(over["open_refunds"]).toBe(0);
      expect(over).not.toHaveProperty("oldest_open_refund");
      // One taken back after its refund left has a case to look at: its outcome is settled.
      expect(over["unresolved_payments"]).toBe(0);
      await world.plays.takeBack(later.payment.theirs ?? "");
      await world.pass(HOUR);
      expect(await world.payment(later.order)).toMatchObject({ state: "reversed", trouble: "taken_back" });
      expect((await measured(world, finance))["unresolved_payments"]).toBe(0);

      // One the partner turned down is still owed.
      world.script.refund = { movements: [], declined: "NOT_ACCEPTED", raw: "turned down" };
      const last = await paid(world);
      await last.end("seller_cancelled");
      await world.pass(MINUTE);
      const [declined] = await world.refunds(last.payment.debit ?? "");
      expect(declined).toMatchObject({ state: "exception" });
      expect(await measured(world, finance)).toMatchObject({
        open_refunds: 1,
        oldest_open_refund: { id: declined?.id },
      });
    }),
  );
  it(
    "count the payouts to send, those the partner hasn't answered and those to check, and the sales held, as their lists do",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const [one, other] = [await paidShop(world), await paidShop(world)];
      await sold(world, one);
      await sold(world, other, 6_000);
      const held = async () => {
        const its = await listed(world, finance, "listStudioHeldSales", "/v1/studio/held-sales?state=held");
        return its.length;
      };
      await world.pass(2 * DAY + 6 * HOUR);
      await prepare(world);
      const prepared = await measured(world, finance);
      expect(prepared).toMatchObject({ payouts_to_send: 2, unanswered_payouts: 0, payouts_to_check: 0, held_sales: 0 });
      expect(prepared).not.toHaveProperty("oldest_unsettled_payout");

      world.script.payout = new PartnerUnreachable("a test that says nothing yet");
      const payout = await onlyPayout(world, one);
      world.clock.advance(MINUTE);
      await sendNow(world, finance, [payout.id]);
      const oldest_unsettled_payout = { id: payout.id, reference: payout.reference, since: at(world) };
      expect(await measured(world, finance)).toMatchObject({
        ...{ payouts_to_send: 1, unanswered_payouts: 1, payouts_to_check: 0, oldest_unsettled_payout },
      });
      await world.pass(DAY);
      await sendNow(world, finance, [(await onlyPayout(world, other)).id]);
      // The day after its instruction it's to be checked, by the clock at each read.
      const later = await measured(world, finance);
      const inState = async (state: string) =>
        (await listed(world, finance, "listStudioPayouts", `/v1/studio/payouts?state=${state}`)).length;
      expect(later).toMatchObject({
        ...{ payouts_to_send: 0, unanswered_payouts: 1, payouts_to_check: 1, oldest_unsettled_payout },
        ...{ unanswered_payouts: await inState("sent"), payouts_to_check: await inState("to_verify") },
        held_sales: await held(),
      });

      world.script.payout = null;
      await world.pass(DAY);
      const paidOut = await measured(world, finance);
      expect(paidOut).toMatchObject({ unanswered_payouts: 0, payouts_to_check: 0 });
      expect(paidOut).not.toHaveProperty("oldest_unsettled_payout");

      // The partner now says that the first failed. It's asked again, and reads paid for a day; then it's to be checked.
      const sent = await onlyPayout(world, one);
      world.script.payout = new PartnerUnreachable("a test that says nothing of it again");
      const refusal = payoutMovement(world, sent, one.merchant, {
        status: "failed",
        code: "REFUSED",
        effectiveAt: null,
      });
      await world.tell(refusal);
      await world.work();
      expect(await onlyPayout(world, one)).toMatchObject({ state: "confirmed", asks: true });
      expect(await measured(world, finance)).toEqual({ ...paidOut, server_time: at(world) });
      world.clock.advance(DAY);
      expect(await measured(world, finance)).toMatchObject({ payouts_to_check: 1, oldest_unsettled_payout });
      expect(await inState("to_verify")).toBe(1);
      // Its record then says so too: nothing more is asked, and it stays to be checked.
      recordPayout(world, refusal);
      await world.pass(DAY);
      expect(await onlyPayout(world, one)).toMatchObject({ trouble: "mismatch", asks: false });
      expect(await measured(world, finance)).toMatchObject({ payouts_to_check: 1, oldest_unsettled_payout });
      world.script.payout = null;

      // A buyer reports what a prepared payout pays: that sale is held, and the payout has nothing left to send.
      const reported = await sold(world, one);
      await world.pass(2 * DAY);
      await prepare(world);
      expect(await measured(world, finance)).toMatchObject({ payouts_to_send: 1, held_sales: 0 });
      expect(await inState("preparing")).toBe(1);
      await report(world, reported.buyer, reported.payment.id, "defective");
      expect(await measured(world, finance)).toMatchObject({ payouts_to_send: 0, held_sales: 1 });
      expect([await inState("preparing"), await held()]).toEqual([0, 1]);
    }),
  );
  it(
    "count the differences not settled and the statements that are missing, as S12 does (F13)",
    trial(async (world) => {
      const pair = { author: await someone(world, "finance"), approver: await someone(world, "admin") };
      const { payment } = await paid(world);
      await world.plays.misstate(payment.theirs ?? "", "collection", null);
      const day = today(world);
      world.script.statement = () => Promise.reject(new PartnerUnreachable("a statement"));
      await nextDay(world);
      const missing = await measured(world, pair.author);
      expect(missing).toMatchObject({ missing_statements: 1, open_differences: 0 });
      expect(missing).not.toHaveProperty("last_statement");

      world.script.statement = null;
      await lookNow(world);
      const { id } = await onlyDifference(world);
      const [found] = await listed(world, pair.author, "listStudioDifferences", "/v1/studio/differences");
      expect(await measured(world, pair.author)).toMatchObject({
        ...{ missing_statements: 0, open_differences: 1 },
        oldest_open_difference: { id, reference: found?.["reference"], since: found?.["opened_at"] },
        last_statement: { day, state: "differs", open_differences: 1 },
      });
      await correct(world, pair, id, "keep_ours");
      const settled = await measured(world, pair.approver);
      expect(settled).toMatchObject({ open_differences: 0, last_statement: { day, open_differences: 0 } });
      expect(settled).not.toHaveProperty("oldest_open_difference");
    }),
  );
  it(
    "ask the partner nothing, and leave no line in the trail",
    scripted(async (world) => {
      const finance = await someone(world, "finance");
      await asked(world);
      const asks = () => [world.asked, world.askedBack, world.askedOut, world.askedDays].map(({ length }) => length);
      const before = asks();
      await measured(world, finance);
      await world.work();
      expect(asks()).toEqual(before);
      const [trail] = await world.sql<[{ lines: number }]>`
        SELECT count(*)::int AS lines FROM app.audit_event WHERE actor_id = ${finance}`;
      expect(trail.lines).toBe(0);
    }),
  );
  it(
    "say that made-up money is, where there's no partner any more (T44)",
    trial(async (world) => {
      const finance = await someone(world, "finance");
      const { sql: db, clock, auth, sms, storage } = world;
      const none = { language: fakeLanguage(), embedding: fakeEmbedding(), speech: fakeSpeech() };
      const app = buildApp(
        { sql: db, healthSql: db, clock, auth, sms, environment: "dev", storage, ...none },
        { logStream: { write: () => undefined } },
      );
      const without = { ...world, app, partner: undefined as unknown as PartnerAdapter };
      expect(await measured(without, finance)).toEqual({ ...NOTHING, simulated: false, server_time: at(world) });
      await asked(world);
      expect(await measured(without, finance)).toMatchObject({ simulated: true, unresolved_payments: 1 });
      // Nobody has a statement to ask for: none is missing.
      await world.pass(2 * DAY);
      expect(await measured(without, finance)).toMatchObject({ missing_statements: 0 });
    }),
  );
});
