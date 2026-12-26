// What a shop owes for a sale it had been paid for, what came back of it, the refund that waits for it and the case that
// follows it hold the shape db/migrations/0068_shop_debts.sql gives them, whatever the API sends (spec §16, §17; T9, T24,
// T34, T38 to T40, T44; F14; FQ128; ADR-077; docs/plans/stage-4-paid-decisions.md sections 2 to 5). Each test writes its
// own rows, with random ids, in a transaction that is rolled back. What the server writes is ../money/shop-debts.test.ts's.
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import {
  caseRow,
  entry,
  giveBackRow,
  over as backAt,
  owed,
  paidSale,
  refundRow,
  writeOwed,
  type Owed,
  type PaidSale,
  type Row,
} from "../money/debt-rows.ts";
import { OPENED } from "../money/orders.ts";
import { newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN = "23503";
const REFUSED = "23000";
const EARLIER = "2027-01-04T07:00:00Z";
const LATER = "2027-01-04T09:00:00Z";

type Body = (sp: TransactionSql) => Promise<unknown>;
class Undo extends Error {}
/** What a commit would say of `body`: its refusal, or "none". It's undone after, unless it's `kept`. */
async function saying(tx: TransactionSql, body: Body, kept = false): Promise<string> {
  const said = await sqlState(tx, async (sp) => {
    await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
    if (!kept) throw new Undo();
  });
  return said === `not a database error: ${String(new Undo())}` ? "none" : said;
}
const trial = (body: (tx: TransactionSql) => Promise<void>) => () => rolledBack(sql, body);
const all =
  (...bodies: readonly Body[]): Body =>
  async (sp) => {
    for (const body of bodies) await body(sp);
  };
const move =
  (table: "support_case" | "refund", of: string, over: Row): Body =>
  (sp) =>
    sp`UPDATE app.${sp(table)} SET ${sp({ updated_at: LATER, ...over })}, version = version + 1 WHERE id = ${of}`;
const writes =
  (sale: PaidSale, rows: Owed, how?: Parameters<typeof writeOwed>[3]): Body =>
  (sp) =>
    writeOwed(sp, sale, rows, how);
/** What comes back of a debt, and nothing said of its end. */
const comes =
  (sale: PaidSale, { debt }: Owed, xof: number, more?: Parameters<typeof giveBackRow>[4]): Body =>
  (sp) =>
    giveBackRow(sp, sale, debt.id, xof, more);
const ended =
  ({ debt }: Owed, at?: string): Body =>
  (sp) =>
    backAt(sp, debt.id, at);

async function world(tx: TransactionSql) {
  await newBooks(tx);
  return paidSale(tx, 150);
}
/** The same, whose shop owes the 15 000 it was paid. */
async function owing(tx: TransactionSql) {
  const sale = await world(tx);
  const rows = owed(sale);
  expect(await saying(tx, writes(sale, rows), true)).toBe("none");
  return { sale, rows };
}

describe("a shop's debt (app.shop_debt; T38, T40; FQ128)", () => {
  it(
    "is what the journal charges its shop, made with the refund that waits and the case that follows it",
    trial(async (tx) => {
      const sale = await world(tx);
      const refused = async (over: Parameters<typeof owed>[1], how?: Parameters<typeof writeOwed>[3]) =>
        saying(tx, writes(sale, owed(sale, over), how));
      expect(await refused({})).toBe("none");
      for (const without of ["debt", "entry", "refund", "case"])
        expect(await refused({}, { without: [without] }), without).toBe(without === "debt" ? FOREIGN : REFUSED);
      // Another sum than its entry's; more than the shop was paid for that sale; a refund of another sum.
      expect(await refused({}, { posted: 14_999 })).toBe(REFUSED);
      expect(await refused({ debt: { owed_xof: 14_999 } })).toBe("none");
      expect(await refused({ debt: { owed_xof: 15_001 } })).toBe(REFUSED);
      expect(await refused({ refund: { amount_xof: 14_999 } })).toBe(REFUSED);
      expect(await refused({ refund: { waits_for: null } })).toBe(REFUSED);
      // An entry that charges the shop with no debt behind it.
      const rows = owed(sale);
      const twice = all(writes(sale, rows, { without: ["refund"] }), (sp) =>
        entry(sp, sale, "paid_share_owed_back", id("sdt"), 1),
      );
      expect(await saying(tx, twice)).toBe(REFUSED);
    }),
  );
  it(
    "names its debit at the debit's own partner, the case that decided it once, and francs",
    trial(async (tx) => {
      const sale = await world(tx);
      const another = await paidSale(tx);
      const refused = async (debt: Row) => saying(tx, writes(sale, owed(sale, { debt })));
      for (const [why, debt] of Object.entries<Row>({
        "nothing owed": { owed_xof: 0 },
        "another currency": { currency: "EUR" },
        "said to be real": { simulated: false },
        "a reference that isn't ours": { reference: "SHOP-0001" },
      }))
        expect(await refused(debt), why).toBe(CHECK);
      for (const [why, debt] of Object.entries<Row>({
        "another partner's": { provider: "autre" },
        "another environment": { environment: "sandbox" },
        "no such debit": { debit_id: id("deb") },
        "no such case": { decided_case_id: id("cas") },
      }))
        expect(await refused(debt), why).toBe(FOREIGN);
      // Already back as it's made.
      expect(await refused({ returned_at: OPENED })).toBe(REFUSED);
      const first = owed(sale);
      expect(await saying(tx, writes(sale, first), true)).toBe("none");
      const again = { reference: first.debt["reference"] };
      expect(await saying(tx, writes(another, owed(another, { debt: again })))).toBe(UNIQUE);
      const decided = { decided_case_id: sale.caseId };
      expect(await saying(tx, writes(another, owed(another, { debt: decided })))).toBe(UNIQUE);
      // Decided by a case about another sale's payment.
      const third = await paidSale(tx);
      const elsewhere = owed(another, { debt: { decided_case_id: third.caseId } });
      expect(await saying(tx, writes(another, elsewhere))).toBe(REFUSED);
      expect(await saying(tx, writes(another, owed(another)))).toBe("none");
      // Another sale's debit isn't what its refund gives back from.
      const others = refundRow(another, first.debt);
      expect(await saying(tx, (sp) => sp`INSERT INTO app.refund ${sp(others)}`)).toBe(FOREIGN);
    }),
  );
  it(
    "is kept as it was made, and only gains the day the whole of it is back",
    trial(async (tx) => {
      const { sale, rows } = await owing(tx);
      const { id: debt } = rows.debt;
      const change =
        (over: Row): Body =>
        (sp) =>
          sp`UPDATE app.shop_debt SET ${sp(over)} WHERE id = ${debt}`;
      const whole = comes(sale, rows, 15_000);
      for (const over of [
        { owed_xof: 14_000 },
        { owed_since: EARLIER },
        { reference: "K4M7-ZZQX" },
        { returned_at: LATER, owed_xof: 14_000 },
        { returned_at: null },
      ])
        expect(await saying(tx, all(whole, change(over))), Object.keys(over).join()).toBe(REFUSED);
      expect(await saying(tx, all(whole, change({ returned_at: EARLIER })))).toBe(CHECK);
      for (const gone of [
        (sp: TransactionSql) => sp`DELETE FROM app.shop_debt WHERE id = ${debt}`,
        (sp: TransactionSql) => sp`TRUNCATE app.shop_debt CASCADE`,
      ])
        expect(await saying(tx, gone)).not.toBe("none");
      expect(await saying(tx, all(whole, ended(rows, LATER)), true)).toBe("none");
      for (const over of [{ returned_at: null }, { returned_at: OPENED }])
        expect(await saying(tx, change(over))).toBe(REFUSED);
    }),
  );
});

describe("what came back of it (app.shop_debt_return; T34, T39, T40)", () => {
  it(
    "is over when all of it is there, and not before: never more, and each part with its own entry",
    trial(async (tx) => {
      const { sale, rows } = await owing(tx);
      // Said to be over too early, or not said.
      expect(await saying(tx, ended(rows))).toBe(REFUSED);
      expect(await saying(tx, all(comes(sale, rows, 14_999), ended(rows)))).toBe(REFUSED);
      expect(await saying(tx, comes(sale, rows, 15_000))).toBe(REFUSED);
      expect(await saying(tx, all(comes(sale, rows, 15_001), ended(rows)))).toBe(REFUSED);
      // An entry of another sum, none, or one with no movement behind it.
      expect(await saying(tx, comes(sale, rows, 5_000, { posted: 4_000 }))).toBe(REFUSED);
      expect(await saying(tx, comes(sale, rows, 5_000, { posted: null }))).toBe(REFUSED);
      expect(await saying(tx, (sp) => entry(sp, sale, "debt_returned", id("sdr"), 5_000))).toBe(REFUSED);
      expect(await saying(tx, comes(sale, rows, 5_000, { over: { happened_at: EARLIER } }))).toBe(REFUSED);
      // In two parts.
      expect(await saying(tx, comes(sale, rows, 5_000), true)).toBe("none");
      expect(await saying(tx, all(comes(sale, rows, 10_001), ended(rows)))).toBe(REFUSED);
      expect(await saying(tx, all(comes(sale, rows, 10_000), ended(rows)), true)).toBe("none");
      expect(await saying(tx, comes(sale, rows, 1))).toBe(REFUSED);
    }),
  );
  it(
    "counts each of the partner's movements and messages once, at the debt's own partner, and is kept",
    trial(async (tx) => {
      const { sale, rows } = await owing(tx);
      const first = { provider_reference: "SIM-REM-1" };
      expect(await saying(tx, comes(sale, rows, 100, { over: first }), true)).toBe("none");
      expect(await saying(tx, comes(sale, rows, 100, { over: first }))).toBe(UNIQUE);
      const [row] = await tx<[{ id: string; message: string }]>`
        SELECT id, message_id AS message FROM app.shop_debt_return WHERE debt_id = ${rows.debt.id}`;
      expect(await saying(tx, comes(sale, rows, 100, { over: { message_id: row.message } }))).toBe(UNIQUE);
      for (const over of [{ environment: "sandbox" }, { debt_id: id("sdt") }, { message_id: id("msg") }])
        expect(await saying(tx, comes(sale, rows, 100, { over })), Object.keys(over).join()).toBe(FOREIGN);
      for (const over of [{ returned_xof: 0 }, { currency: "EUR" }, { provider_reference: "de la boutique" }])
        expect(await saying(tx, comes(sale, rows, 100, { over })), Object.keys(over).join()).toBe(CHECK);
      for (const body of [
        (sp: TransactionSql) => sp`UPDATE app.shop_debt_return SET returned_xof = 99 WHERE id = ${row.id}`,
        (sp: TransactionSql) => sp`DELETE FROM app.shop_debt_return WHERE id = ${row.id}`,
        (sp: TransactionSql) => sp`TRUNCATE app.shop_debt_return`,
      ])
        expect(await saying(tx, body)).toBe(REFUSED);
    }),
  );
});

describe("what the partner says otherwise of (app.debt_left; T34; FQ128)", () => {
  const SAID = {
    ...{ kind: "repayment", providerReference: "SIM-REM-1", reference: "K4M7-ZZQX", merchant: "mer_a", code: "DONE" },
    ...{ status: "confirmed", amount: 5_000, currency: "XOF" },
  };
  /** A message of the partner's, as it's stored; its id. */
  const message = async (sp: TransactionSql, said: Row, over: Row = {}) => {
    const made = id("msg");
    await sp`INSERT INTO app.partner_message ${sp({
      ...{ id: made, provider: "simulated", environment: "simulation", event_id: made, raw: Buffer.from(made) },
      ...{ said: sp.json(said as Parameters<typeof sp.json>[0]), received_at: OPENED, ...over },
    })}`;
    return made;
  };
  it(
    "is no longer back, from the message's arrival, and holds the refund and its case",
    trial(async (tx) => {
      const { sale, rows } = await owing(tx);
      const told = await message(tx, SAID);
      const first = { over: { provider_reference: SAID.providerReference, message_id: told } };
      expect(await saying(tx, all(comes(sale, rows, 5_000, first), comes(sale, rows, 10_000), ended(rows)), true)).toBe(
        "none",
      );
      const left = async (sp: TransactionSql) =>
        (await sp<[{ left: number }]>`SELECT app.debt_left(${rows.debt.id})::int AS left`)[0].left;
      const saidThen = async (said: Row, over: Row = {}) => {
        let then = -1;
        const heard: Body = async (sp) => {
          await message(sp, said, over);
          then = await left(sp);
        };
        expect(await saying(tx, heard)).toBe("none");
        return then;
      };
      expect(await left(tx)).toBe(0);
      // Told again, or late that it was on its way; about another movement, at another partner, or of another kind.
      expect(await saidThen({ ...SAID, code: "OK", effectiveAt: "1" })).toBe(0);
      expect(await saidThen({ ...SAID, status: "pending" })).toBe(0);
      expect(await saidThen({ ...SAID, status: "reversed", providerReference: "SIM-REM-2" })).toBe(0);
      expect(await saidThen({ ...SAID, status: "reversed", kind: "collection" })).toBe(0);
      expect(await saidThen({ ...SAID, status: "reversed" }, { environment: "sandbox" })).toBe(0);
      for (const over of [
        { status: "reversed" },
        { status: "failed" },
        { status: "unknown" },
        { amount: 4_999 },
        { currency: "EUR" },
        { merchant: null },
        { reference: "K4M7-ZZZZ" },
      ])
        expect(await saidThen({ ...SAID, ...over }), Object.entries(over).join()).toBe(5_000);

      const sent = { state: "submitted", to_send: false, first_sent_at: LATER, sent_at: LATER };
      const over = { state: "resolved", resolved_at: LATER };
      const denied: Body = (sp) => message(sp, { ...SAID, status: "reversed" });
      const leaves = move("refund", rows.refund.id, sent);
      const ends = move("support_case", rows.follows.id, over);
      expect(await saying(tx, all(denied, leaves))).toBe(REFUSED);
      expect(await saying(tx, all(denied, ends))).toBe(REFUSED);
      // Sent, or over, before it's denied: each goes on from there.
      expect(await saying(tx, all(leaves, ends), true)).toBe("none");
      expect(await saying(tx, denied, true)).toBe("none");
      expect(
        await saying(
          tx,
          move("refund", rows.refund.id, { state: "exception", trouble: "refused", trouble_since: LATER }),
        ),
      ).toBe("none");
      expect(
        await saying(
          tx,
          move("refund", rows.refund.id, {
            ...sent,
            sent_at: "2027-01-04T10:00:00Z",
            updated_at: "2027-01-04T10:00:00Z",
          }),
        ),
      ).toBe(REFUSED);
      expect(await saying(tx, move("support_case", rows.follows.id, {}))).toBe("none");
    }),
  );
});

describe("the refund that waits for it (app.refund.waits_for; T34, T39; FQ126, FQ128)", () => {
  const SENT = { state: "submitted", to_send: false, first_sent_at: LATER, sent_at: LATER };
  it(
    "isn't sent before the whole debt is back, and never stops waiting for it",
    trial(async (tx) => {
      const { sale, rows } = await owing(tx);
      const refund = rows.refund.id;
      expect(await saying(tx, move("refund", refund, SENT))).toBe(REFUSED);
      expect(await saying(tx, move("refund", refund, { waits_for: null }))).toBe(REFUSED);
      expect(await saying(tx, comes(sale, rows, 14_999), true)).toBe("none");
      expect(await saying(tx, move("refund", refund, SENT))).toBe(REFUSED);
      expect(await saying(tx, all(comes(sale, rows, 1), ended(rows)), true)).toBe("none");
      expect(await saying(tx, move("refund", refund, { ...SENT, waits_for: null }))).toBe(REFUSED);
      expect(await saying(tx, move("refund", refund, SENT))).toBe("none");
    }),
  );
  it(
    "waits for the same debt when it's made again",
    trial(async (tx) => {
      const { sale, rows } = await owing(tx);
      expect(await saying(tx, all(comes(sale, rows, 15_000), ended(rows)), true)).toBe("none");
      const refused = { state: "exception", trouble: "refused", trouble_since: LATER };
      const closed = { state: "resolved_unpaid", trouble: null, trouble_since: null };
      const steps = all(move("refund", rows.refund.id, SENT), move("refund", rows.refund.id, refused));
      const again = (over: Row = {}) =>
        all(steps, move("refund", rows.refund.id, closed), (sp) => {
          const next = refundRow(sale, rows.debt, {
            replaces: rows.refund.id,
            created_at: LATER,
            updated_at: LATER,
            ...over,
          });
          return sp`INSERT INTO app.refund ${sp(next)}`;
        });
      expect(await saying(tx, again())).toBe("none");
      expect(await saying(tx, again({ waits_for: null }))).toBe(REFUSED);
    }),
  );
});

describe("the case that follows it (app.support_case.debt_id; T9, T34)", () => {
  const OVER = { state: "resolved", resolved_at: LATER };
  it(
    "goes on while the shop owes, one for each debt, beside one about the partner taking the payment back",
    trial(async (tx) => {
      const { sale, rows } = await owing(tx);
      const { follows, debt } = rows;
      expect(await saying(tx, move("support_case", follows.id, OVER))).toBe(REFUSED);
      expect(await saying(tx, (sp) => sp`INSERT INTO app.support_case ${sp(caseRow(sale, debt))}`)).toBe(UNIQUE);
      expect(await saying(tx, move("support_case", follows.id, { debt_id: null }))).toBe(REFUSED);
      expect(await saying(tx, comes(sale, rows, 5_000), true)).toBe("none");
      expect(await saying(tx, move("support_case", follows.id, OVER))).toBe(REFUSED);
      expect(await saying(tx, all(comes(sale, rows, 10_000), ended(rows)), true)).toBe("none");
      expect(await saying(tx, move("support_case", follows.id, OVER))).toBe("none");
    }),
  );
  it(
    "is about that debt's own payment, is no other kind's, and has no side of the shop's",
    trial(async (tx) => {
      const sale = await world(tx);
      const another = await paidSale(tx);
      const rows = owed(sale);
      const about = async (over: Row) =>
        saying(
          tx,
          all(
            writes(sale, rows, { without: ["case"] }),
            (sp) => sp`INSERT INTO app.support_case ${sp(caseRow(sale, rows.debt, over))}`,
          ),
        );
      expect(await about({})).toBe("none");
      expect(await about({ payment_id: another.payment })).toBe(REFUSED);
      expect(await about({ debt_id: null })).toBe(REFUSED);
      const buyers = { opened_by: "buyer", user_id: sale.buyer, statement: "Une question.", problem: "other" };
      expect(await about({ ...buyers, kind: "payment_problem" })).toBe(CHECK);
      const [shop] = await tx<[{ branch_id: string; merchant_id: string }]>`
        SELECT b.id AS branch_id, b.merchant_id FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id
        WHERE o.id = ${sale.order}`;
      const side = {
        ...{ id: id("bca"), reference: "K4M7-SDQX", case_id: rows.follows.id, ...shop, kind: "payment_taken_back" },
        ...{ order_id: sale.order, state: "open", version: 1, opened_at: OPENED, updated_at: OPENED },
      };
      expect(
        await saying(
          tx,
          all(writes(sale, rows), (sp) => sp`INSERT INTO app.branch_case ${sp(side)}`),
        ),
      ).toBe(REFUSED);
    }),
  );
  it(
    "says when the money came back, with no words and nobody named, and no other case does",
    trial(async (tx) => {
      const { sale, rows } = await owing(tx);
      const step = (caseId: string, over: Row = {}): Body => {
        const row = { case_id: caseId, position: 1, kind: "money_returned", at: LATER, photos: 0, ...over };
        return (sp) => sp`INSERT INTO app.support_case_event ${sp(row)}`;
      };
      expect(await saying(tx, step(rows.follows.id))).toBe("none");
      expect(await saying(tx, step(rows.follows.id, { text: "Tout est revenu." }))).toBe(CHECK);
      expect(await saying(tx, step(rows.follows.id, { operator_id: "usr_admin" }))).toBe(CHECK);
      expect(await saying(tx, step(sale.caseId))).toBe(REFUSED);
    }),
  );
});
