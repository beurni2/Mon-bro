// Payments, their history and the partner's words hold the shape db/migrations/0059_payments.sql gives them, whatever the
// API sends (spec §15, §27; T33 to T35, T41, T44, T55, T56; ADR-076; docs/plans/stage-4-payments.md sections 2 and 5).
// Each test writes its own rows, with random ids, in a transaction that is rolled back.
import { fakeClock, lockOrder, openOrder, post, recordDebit, startPayment } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { OPENED, taken, terms } from "../money/orders.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN = "23503";
const REFUSED = "23000";
const NOT_NULL = "23502";
const now = fakeClock(OPENED).peek();
const PARTNER = { provider: "simulated", environment: "simulation", simulated: true } as const;

type Row = Readonly<Record<string, unknown>>;
/** What a commit would say: its refusal, or "none". */
const atCommit = (tx: TransactionSql, body: (sp: TransactionSql) => Promise<unknown>) =>
  sqlState(tx, async (sp) => {
    await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
  });

class Undo extends Error {}
/** What `body` came to, undone after. */
async function rolledBackIn(tx: TransactionSql, body: (sp: TransactionSql) => Promise<unknown>): Promise<string> {
  const said = await sqlState(tx, async (sp) => {
    await body(sp);
    throw new Undo();
  });
  return said === `not a database error: ${String(new Undo())}` ? "none" : said;
}

let drawn = 0;
const reference = () => `P4M7-${"ABCDEFGHJKLMNPQRSTUVWXYZ"[(drawn += 1) % 24] ?? "A"}${"23456789"[drawn % 8] ?? "2"}QX`;

/** An open order beside the simulated partner's tables, and its debits. */
async function world(tx: TransactionSql) {
  await newBooks(tx);
  const order = await openOrder(tx, await terms(tx), now);
  /** A debit, as a payment that has it names it. */
  const debit = async (of: string | null, xof = 15_000) => {
    const locked = of === null ? null : await lockOrder(tx, of);
    const said = taken(now, xof);
    const { debitId } = await recordDebit(tx, locked, said, now);
    return { debit_id: debitId, provider_reference: said.providerReference };
  };
  return { order, debit, another: async () => openOrder(tx, await terms(tx), now) };
}
/** A payment waiting for the partner, unless `r` says otherwise. */
const payment = (order: string | null, r: Row = {}) => ({
  id: id("pay"),
  reference: reference(),
  ...PARTNER,
  order_id: order,
  started_at: OPENED,
  state: "pending",
  version: 1,
  updated_at: OPENED,
  ...r,
});
const insert = (tx: TransactionSql, row: Row) => tx`INSERT INTO app.payment ${tx(row)}`;
/** The case the server opens about a payment taken back (./recovery.test.ts). */
const recovering = (tx: TransactionSql, payment: string) => tx`
  INSERT INTO app.support_case (id, reference, kind, opened_by, payment_id, state, version, opened_at, updated_at)
  VALUES (${id("cas")}, ${reference()}, 'money_recovery', 'studio', ${payment}, 'open', 1, ${OPENED}, ${OPENED})`;
const settled = { settled_at: OPENED };
const trouble = (name: string) => ({ state: "to_verify", trouble: name, trouble_since: OPENED });

const trial = (body: (tx: TransactionSql) => Promise<void>) => () => rolledBack(sql, body);

describe("a payment", () => {
  it(
    "says of its money what its state allows, and nothing else (T34)",
    trial(async (tx) => {
      const { order, debit } = await world(tx);
      const [paid, back] = [await debit(order), await debit(order)];
      const source = { id: back.debit_id, happenedAt: now.epochMicroseconds };
      await post(tx, back.debit_id, { kind: "payment_taken_back", amount: 15_000 }, source, now);
      const good: Row[] = [
        payment(order),
        payment(order, { state: "failed", ...settled }),
        payment(order, { state: "confirmed", ...paid, ...settled }),
        payment(order, { state: "reversed", ...back, reversed_at: OPENED, ...settled }),
        payment(order, trouble("unknown_status")),
        payment(order, { ...trouble("answers_disagree"), ...settled }),
        // The partner told of something that its record then has no trace of.
        payment(order, trouble("answers_disagree")),
        payment(order, { ask_since: OPENED }),
      ];
      // Each alone: one that's undone leaves its order's place to the next.
      for (const row of good) {
        const said = await rolledBackIn(tx, async (sp) => {
          await insert(sp, row);
          // Nobody bears what was taken back of it: a case says so (0064).
          if (row["state"] === "reversed") await recovering(sp, row["id"] as string);
          await sp`SET CONSTRAINTS ALL IMMEDIATE`;
        });
        expect([row["state"], said]).toEqual([row["state"], "none"]);
      }
    }),
  );
  it(
    "is refused when its state and its money disagree",
    trial(async (tx) => {
      const { order, debit } = await world(tx);
      const paid = await debit(order);
      const bad: Record<string, Row> = {
        "confirmed without what was taken": { state: "confirmed", ...settled },
        "pending with a debit": { ...paid },
        "failed with a debit": { state: "failed", ...paid, ...settled },
        "pending and settled": settled,
        "failed and never settled": { state: "failed" },
        "to verify without a reason": { state: "to_verify" },
        "a reason without its date": { state: "to_verify", trouble: "mismatch" },
        "in progress and troubled": { trouble: "mismatch", trouble_since: OPENED },
        "taken back without a date": { state: "reversed", ...paid, ...settled },
        "a date of taking back, and not taken back": {
          state: "confirmed",
          ...paid,
          reversed_at: OPENED,
          ...settled,
        },
        "another sum, and none taken": trouble("wrong_amount"),
        "not asked, with an order": { ...trouble("not_asked"), ...paid },
        "no answer, which the clock says": trouble("no_answer"),
        "real money said to be made up": { environment: "live" },
        "a simulated partner's real money": { environment: "live", simulated: false },
        "a state of nobody's": { state: "refunded" },
        "for another shop, and none taken": { for_another_shop: true },
        "said without when": { partner_status: "pending" },
      };
      for (const [name, over] of Object.entries(bad))
        expect([name, await sqlState(tx, (sp) => insert(sp, payment(order, over)))]).toEqual([name, CHECK]);
      const none = payment(null);
      expect(await sqlState(tx, (sp) => insert(sp, none))).toBe(CHECK);
      expect(await sqlState(tx, (sp) => insert(sp, payment(order, { reference: null })))).toBe(NOT_NULL);
    }),
  );
  it(
    "is the only one of its order not settled (T33), and its reference is its own",
    trial(async (tx) => {
      const { order, another } = await world(tx);
      const first = payment(order);
      await insert(tx, first);
      expect(await sqlState(tx, (sp) => insert(sp, payment(order)))).toBe(UNIQUE);
      expect(await sqlState(tx, (sp) => insert(sp, payment(order, trouble("unknown_status"))))).toBe(UNIQUE);
      const other = await another();
      expect(await sqlState(tx, (sp) => insert(sp, payment(other, { reference: first.reference })))).toBe(UNIQUE);
      await insert(tx, payment(other));
      await insert(tx, payment(order, { state: "failed", ...settled }));
    }),
  );
  it(
    "has a debit of its own order and partner, which no other payment has",
    trial(async (tx) => {
      const { order, debit, another } = await world(tx);
      const paid = await debit(order);
      const confirmed = (of: string, r: Row = {}) => payment(of, { state: "confirmed", ...paid, ...settled, ...r });
      expect(await sqlState(tx, async (sp) => insert(sp, confirmed(await another())))).toBe(FOREIGN);
      expect(await sqlState(tx, (sp) => insert(sp, confirmed(order, { provider: "another" })))).toBe(FOREIGN);
      await insert(tx, confirmed(order));
      expect(await sqlState(tx, (sp) => insert(sp, confirmed(order)))).toBe(UNIQUE);
    }),
  );
  it(
    "that repeats another has its order and a debit, and one nobody asked for has a debit alone",
    trial(async (tx) => {
      const { order, debit, another } = await world(tx);
      const first = payment(order);
      await insert(tx, first);
      const second = { repeats: first.id, state: "confirmed", ...(await debit(order)), ...settled };
      expect(await sqlState(tx, (sp) => insert(sp, payment(order, { repeats: first.id })))).toBe(CHECK);
      expect(await sqlState(tx, async (sp) => insert(sp, payment(await another(), second)))).toBe(FOREIGN);
      expect(await sqlState(tx, (sp) => insert(sp, payment(order, { ...second, sent_at: OPENED })))).toBe(CHECK);
      await insert(tx, payment(order, second));
      const unasked = { ...trouble("not_asked"), ...(await debit(null, 700)) };
      expect(await sqlState(tx, (sp) => insert(sp, payment(null, { ...unasked, sent_at: OPENED })))).toBe(CHECK);
      await insert(tx, payment(null, unasked));
    }),
  );
  it(
    "says of its money what the journal says, at the commit (T34, T35)",
    trial(async (tx) => {
      const { order, debit } = await world(tx);
      const wrong = await debit(order, 14_500);
      expect(await atCommit(tx, (sp) => insert(sp, payment(order, { state: "confirmed", ...wrong, ...settled })))).toBe(
        REFUSED,
      );
      expect(await atCommit(tx, (sp) => insert(sp, payment(order, { ...trouble("wrong_amount"), ...wrong })))).toBe(
        "none",
      );
      const paid = await debit(order);
      const bad: Record<string, Row> = {
        "under another reference than the debit's": payment(order, {
          state: "confirmed",
          ...paid,
          provider_reference: "SIM-2",
          ...settled,
        }),
        "taken back, and not in the journal": payment(order, {
          state: "reversed",
          ...paid,
          reversed_at: OPENED,
          ...settled,
        }),
        "asked by nobody, with an order's debit": payment(null, { ...trouble("not_asked"), ...paid }),
      };
      for (const [name, row] of Object.entries(bad))
        expect([name, await atCommit(tx, (sp) => insert(sp, row))]).toEqual([name, REFUSED]);
      const source = { id: paid.debit_id, happenedAt: now.epochMicroseconds };
      await post(tx, paid.debit_id, { kind: "payment_taken_back", amount: 15_000 }, source, now);
      const confirmed = payment(order, { state: "confirmed", ...paid, ...settled });
      expect(await atCommit(tx, (sp) => insert(sp, confirmed))).toBe(REFUSED);
    }),
  );
  it(
    "keeps what it is and what was taken for it, one version at a time",
    trial(async (tx) => {
      const { order, debit } = await world(tx);
      const paid = await debit(order);
      const row = payment(order, {
        state: "confirmed",
        ...paid,
        sent_at: OPENED,
        ...settled,
      });
      await insert(tx, row);
      const change = (columns: Row, version = 2) =>
        sqlState(tx, (sp) => sp`UPDATE app.payment SET ${sp({ version, ...columns })} WHERE id = ${row.id}`);
      const later = "2027-01-04T09:00:00Z";
      for (const columns of [
        { reference: reference() },
        { order_id: null },
        { started_at: later, updated_at: later },
        { sent_at: later },
        { sent_at: null },
        { provider_reference: "SIM-2" },
        { for_another_shop: true },
        { settled_at: later },
        { state: "pending", debit_id: null, settled_at: null },
        { debit_id: null },
        { updated_at: "2027-01-04T07:59:59Z" },
      ])
        expect([columns, await change(columns)]).toEqual([columns, REFUSED]);
      expect(await change({ network: "Réseau A" }, 3)).toBe(REFUSED);
      expect(await change({ network: "Réseau A" }, 1)).toBe(REFUSED);
      expect(await change({ network: "Réseau A" })).toBe("none");
      expect(await change({ state: "reversed", reversed_at: later }, 3)).toBe("none");
      expect(await change({ state: "confirmed", reversed_at: null }, 4)).toBe(REFUSED);
    }),
  );
  it(
    "is made up only beside the partner that makes it up, and is never erased (T44)",
    trial(async (tx) => {
      const { order } = await world(tx);
      await insert(tx, payment(order));
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.payment`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.payment CASCADE`)).toBe(REFUSED);
      await dropBooks(tx);
      expect(await sqlState(tx, (sp) => insert(sp, payment(order, { state: "failed", ...settled })))).toBe(REFUSED);
    }),
  );
});

describe("the partner's words and a payment's history", () => {
  const message = (r: Row = {}) => ({
    id: id("msg"),
    provider: "simulated",
    environment: "simulation",
    event_id: id("evt"),
    raw: Buffer.from("{}"),
    received_at: OPENED,
    ...r,
  });
  const keep = (tx: TransactionSql, row: Row) => tx`INSERT INTO app.partner_message ${tx(row)}`;

  it(
    "keep a message once by its own id at that partner, in that environment",
    trial(async (tx) => {
      const row = message();
      await keep(tx, row);
      expect(await sqlState(tx, (sp) => keep(sp, message({ event_id: row.event_id })))).toBe(UNIQUE);
      await keep(tx, message({ event_id: row.event_id, environment: "test" }));
      await keep(tx, message({ event_id: row.event_id, provider: "another" }));
      for (const over of [{ event_id: "" }, { event_id: "a\nb" }, { about_kind: "collection" }, { outcome: "applied" }])
        expect([over, await sqlState(tx, (sp) => keep(sp, message(over)))]).toEqual([over, CHECK]);
    }),
  );
  it(
    "keep it as it came, and write what came of it once",
    trial(async (tx) => {
      const { id: of } = message();
      await keep(tx, message({ id: of }));
      const change = (columns: Row) =>
        sqlState(tx, (sp) => sp`UPDATE app.partner_message SET ${sp(columns)} WHERE id = ${of}`);
      expect(await change({ raw: Buffer.from("[]") })).toBe(REFUSED);
      expect(await change({ event_id: "another" })).toBe(REFUSED);
      expect(await change({ handled_at: OPENED, outcome: "applied" })).toBe("none");
      expect(await change({ outcome: "unread" })).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.partner_message WHERE id = ${of}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.partner_message CASCADE`)).toBe(REFUSED);
    }),
  );
  it(
    "are never changed, nor taken away",
    trial(async (tx) => {
      const { order } = await world(tx);
      const started = await startPayment(tx, await lockOrder(tx, order), PARTNER, now);
      if (started.outcome !== "started") throw new Error(started.outcome);
      const of = started.paymentId;
      const answer = {
        id: id("ans"),
        provider: "simulated",
        environment: "simulation",
        kind: "collection",
        reference: reference(),
        readable: true,
        raw: Buffer.from("{}"),
        heard_at: OPENED,
      };
      await tx`INSERT INTO app.partner_answer ${tx(answer)}`;
      for (const run of [
        (sp: TransactionSql) => sp`UPDATE app.payment_event SET kind = 'confirmed' WHERE payment_id = ${of}`,
        (sp: TransactionSql) => sp`DELETE FROM app.payment_event WHERE payment_id = ${of}`,
        (sp: TransactionSql) => sp`TRUNCATE app.payment_event`,
        (sp: TransactionSql) => sp`UPDATE app.partner_answer SET readable = false WHERE id = ${answer.id}`,
        (sp: TransactionSql) => sp`DELETE FROM app.partner_answer WHERE id = ${answer.id}`,
        (sp: TransactionSql) => sp`TRUNCATE app.partner_answer CASCADE`,
      ])
        expect(await sqlState(tx, run)).toBe(REFUSED);
    }),
  );
  it(
    "say in each step what brought it: a message heard, an answer given, once each",
    trial(async (tx) => {
      const { order } = await world(tx);
      const started = await startPayment(tx, await lockOrder(tx, order), PARTNER, now);
      if (started.outcome !== "started") throw new Error(started.outcome);
      const row = message();
      await keep(tx, row);
      const step = (r: Row) =>
        sqlState(
          tx,
          (sp) => sp`INSERT INTO app.payment_event ${sp({ payment_id: started.paymentId, at: OPENED, ...r })}`,
        );
      expect(await step({ kind: "heard" })).toBe(CHECK);
      expect(await step({ kind: "answered" })).toBe(CHECK);
      expect(await step({ kind: "sent", message_id: row.id })).toBe(CHECK);
      expect(await step({ kind: "sent", said: "pending" })).toBe(CHECK);
      expect(await step({ kind: "heard", message_id: row.id, by_operator: id("usr") })).toBe(CHECK);
      expect(await step({ kind: "cancelled" })).toBe(CHECK);
      expect(await step({ kind: "heard", message_id: row.id, said: "confirmed" })).toBe("none");
      expect(await step({ kind: "heard", message_id: row.id, said: "confirmed" })).toBe(UNIQUE);
      expect(await step({ kind: "asked", by_operator: id("usr") })).toBe("none");
    }),
  );
});
