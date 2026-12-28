// A payment taken back has its case, and Studio's proofs their rules, in the shape db/migrations/0064_recovery.sql gives
// them, whatever the API sends (spec §17, §19; T9, T14, T24, T42; F10's half; docs/plans/stage-4-disputes.md). Each test
// writes its own rows, with random ids, in a transaction that is rolled back. What the API writes is
// ../support/recovery.test.ts's and ../support/proofs.test.ts's.
import { coverTakenBack, fakeClock, openOrder, post, recordDebit, setFinalPrice } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { OPENED, paidOrder, taken, terms } from "../money/orders.ts";
import { newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
const now = fakeClock(OPENED).peek();
const LATER = "2027-01-04T09:00:00Z";

type Row = Readonly<Record<string, unknown>>;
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
let drawn = 0;
const reference = () => `R4M7-${"ABCDEFGHJKLMNPQRSTUVWXYZ"[(drawn += 1) % 24] ?? "A"}${"23456789"[drawn % 8] ?? "2"}QX`;
type Table =
  | "support_case"
  | "support_case_event"
  | "support_case_proof"
  | "branch_case"
  | "branch_case_event"
  | "payment"
  | "upload"
  | "job";
const insert =
  (table: Table, row: Row): Body =>
  (sp) =>
    sp`INSERT INTO app.${sp(table)} ${sp(row)}`;
const all =
  (...bodies: readonly Body[]): Body =>
  async (sp) => {
    for (const body of bodies) await body(sp);
  };
const move =
  (table: "support_case" | "branch_case" | "payment", of: string, over: Row): Body =>
  (sp) =>
    sp`UPDATE app.${sp(table)} SET ${sp({ updated_at: LATER, ...over })}, version = version + 1 WHERE id = ${of}`;

/** A sale paid for with 15 000, which the partner took back; and a second debit of it, taken back too. */
async function world(tx: TransactionSql) {
  await newBooks(tx);
  const { order, debit } = await paidOrder(tx, now);
  const source = { id: debit, happenedAt: now.epochMicroseconds };
  await post(tx, debit, { kind: "payment_taken_back", amount: 15_000 }, source, now);
  const again = await recordDebit(tx, order, taken(now, 15_000), now);
  await post(tx, again.debitId, { kind: "payment_taken_back", amount: 15_000 }, { ...source, id: again.debitId }, now);
  const [at] = await tx<[{ buyer: string; branch_id: string; merchant_id: string }]>`
    SELECT o.user_id AS buyer, o.branch_id, b.merchant_id
    FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${order.id}`;
  const shop = { branch_id: at.branch_id, merchant_id: at.merchant_id };
  const someone = async () => {
    const user = id("usr");
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${OPENED}, ${OPENED})`;
    return user;
  };
  /** The payment of `of`, taken back, unless `over` says otherwise. */
  const payment = async (of: string, over: Row = {}): Promise<Row & { readonly id: string }> => {
    const [its] = await tx<[{ provider_reference: string }]>`
      SELECT provider_reference FROM app.debit WHERE id = ${of}`;
    return {
      ...{ id: id("pay"), reference: reference(), order_id: order.id, provider: "simulated" },
      ...{ environment: "simulation", simulated: true, debit_id: of, provider_reference: its.provider_reference },
      ...{ state: "reversed", started_at: OPENED, settled_at: OPENED, reversed_at: OPENED, version: 1 },
      ...{ updated_at: OPENED, ...over },
    };
  };
  const borne =
    (of: string): Body =>
    (sp) =>
      coverTakenBack(sp, of, false, { ...source, id: of }, now);
  const first = await payment(debit);
  return {
    ...{ order: order.id, buyer: at.buyer, shop, someone, borne, debit, second: again.debitId, first },
    repeat: await payment(again.debitId, { repeats: first.id }),
    admin: await someone(),
  };
}
type World = Awaited<ReturnType<typeof world>>;

const OPEN = { state: "open", version: 1, opened_at: OPENED, updated_at: OPENED };
/** The case the server opens about a payment taken back. */
const recovery = (payment: string, over: Row = {}): Row & { readonly id: string } => ({
  ...{ id: id("cas"), reference: reference(), kind: "money_recovery", opened_by: "studio", payment_id: payment },
  ...OPEN,
  ...over,
});
/** Its shop's side, about the sale the payment paid for. */
const side = ({ shop, order }: World, caseId: string, over: Row = {}): Row & { readonly id: string } => ({
  ...{ id: id("bca"), reference: reference(), case_id: caseId, ...shop, kind: "payment_taken_back", order_id: order },
  ...OPEN,
  ...over,
});
const OVER = { state: "resolved", resolved_at: LATER };
/** The payment that paid, with its case and its shop's side. */
async function opened(tx: TransactionSql, of: World) {
  const its = recovery(of.first.id);
  const shops = side(of, its.id);
  const rows = all(insert("payment", of.first), insert("support_case", its), insert("branch_case", shops));
  expect(await saying(tx, rows, true)).toBe("none");
  return { caseId: its.id, side: shops.id };
}
const ends = ({ caseId, side: shops }: { caseId: string; side: string }): Body =>
  all(
    move("support_case", caseId, OVER),
    move("branch_case", shops, { state: "resolved", outcome: "closed", decided_at: LATER }),
  );

describe("the case of a payment taken back (0064)", () => {
  it(
    "is nobody's: no words, nobody who opened it, no buyer, no problem, about that payment alone",
    trial(async (tx) => {
      const of = await world(tx);
      const refused = async (over: Row) =>
        saying(tx, async (sp) => {
          const row = recovery(of.first.id, over);
          await all(
            insert("payment", of.first),
            insert("support_case", row),
            insert("branch_case", side(of, row.id)),
          )(sp);
        });
      expect(await refused({})).toBe("none");
      for (const [why, over] of Object.entries<Row>({
        "with words": { statement: "Le partenaire a repris l'argent." },
        "with its buyer": { user_id: of.buyer },
        "with who opened it": { opener_id: of.admin },
        "with a problem": { problem: "other" },
        "opened by a buyer": { opened_by: "buyer" },
        "opened by a shop": { opened_by: "shop" },
        "about no payment": { payment_id: null },
      }))
        expect(await refused(over), why).toBe(CHECK);
      // Every other kind says why it's there.
      const other = { kind: "other", opened_by: "buyer", user_id: of.buyer, payment_id: null };
      expect(await saying(tx, insert("support_case", recovery(of.first.id, other)))).toBe(CHECK);
      const said = { ...other, statement: "Une question." };
      expect(await saying(tx, insert("support_case", recovery(of.first.id, said)))).toBe("none");
      // A payment that stands isn't one.
      const stands = { state: "confirmed", reversed_at: null };
      const about = all(insert("payment", { ...of.first, ...stands }), insert("support_case", recovery(of.first.id)));
      expect(await saying(tx, about)).toBe(REFUSED);
    }),
  );
  it(
    "goes on while nobody bears what's missing, one at a time, and ends with its date alone (T42)",
    trial(async (tx) => {
      const of = await world(tx);
      expect(await saying(tx, insert("payment", of.first))).toBe(REFUSED);
      // Taken back once it was paid, as the partner does it, the same.
      const paid = insert("payment", { ...of.first, state: "confirmed", reversed_at: null });
      const back = move("payment", of.first.id, { state: "reversed", reversed_at: LATER });
      const itsCase = recovery(of.first.id);
      const both = all(insert("support_case", itsCase), insert("branch_case", side(of, itsCase.id)));
      expect(await saying(tx, all(paid, back))).toBe(REFUSED);
      expect(await saying(tx, all(paid, back, both))).toBe("none");
      const its = await opened(tx, of);
      expect(await saying(tx, insert("support_case", recovery(of.first.id)))).toBe(UNIQUE);
      expect(await saying(tx, ends(its))).toBe(REFUSED);
      // Borne, it may end, and then the money that's missing no more needs none.
      expect(await saying(tx, of.borne(of.debit), true)).toBe("none");
      const resolution = { outcome: "closed", resolution_message: "Réglé.", resolution_reason: "Vérifié." };
      for (const over of [
        { ...OVER, ...resolution, resolved_by: of.admin },
        { ...OVER, outcome: "closed" },
      ])
        expect(await saying(tx, move("support_case", its.caseId, over))).toBe(CHECK);
      for (const over of [{ state: "resolved" }, { resolved_at: LATER }])
        expect(await saying(tx, move("support_case", its.caseId, over))).toBe(CHECK);
      expect(await saying(tx, move("support_case", its.caseId, { next_news_at: LATER }))).toBe(CHECK);
      expect(await saying(tx, move("support_case", its.caseId, OVER))).toBe(REFUSED);
      expect(await saying(tx, ends(its), true)).toBe("none");
      const next = recovery(of.first.id);
      expect(await saying(tx, all(insert("support_case", next), insert("branch_case", side(of, next.id))))).toBe(
        "none",
      );
    }),
  );
  it(
    "has its shop's side when it paid for that shop's sale, and none for a second debit",
    trial(async (tx) => {
      const of = await world(tx);
      const theirs = await paidOrder(tx, now);
      const its = recovery(of.first.id);
      const start = all(insert("payment", of.first), insert("support_case", its));
      expect(await saying(tx, start)).toBe(REFUSED);
      for (const over of [
        { order_id: theirs.order.id },
        { kind: "dispute" },
        { kind: "sale" },
        { kind: "restriction" },
      ])
        expect(await saying(tx, all(start, insert("branch_case", side(of, its.id, over)))), JSON.stringify(over)).toBe(
          REFUSED,
        );
      expect(await saying(tx, all(start, insert("branch_case", side(of, its.id))), true)).toBe("none");
      const again = recovery(of.repeat.id);
      const both = all(insert("payment", of.repeat), insert("support_case", again));
      expect(await saying(tx, all(both, insert("branch_case", side(of, again.id))))).toBe(REFUSED);
      expect(await saying(tx, both)).toBe("none");
      // Of a payment taken back only: a shop's own case about the sale isn't one.
      const asked = {
        kind: "shop_sale",
        opened_by: "shop",
        opener_id: of.admin,
        payment_id: null,
        statement: "Pourquoi ?",
      };
      const sale = recovery(of.first.id, asked);
      expect(await saying(tx, all(insert("support_case", sale), insert("branch_case", side(of, sale.id))))).toBe(
        REFUSED,
      );
    }),
  );
  it(
    "is opened and ended by the server's own steps, which no other case has",
    trial(async (tx) => {
      const of = await world(tx);
      const { caseId, side: shops } = await opened(tx, of);
      const other = recovery(of.first.id, {
        ...{ kind: "other", opened_by: "buyer", user_id: of.buyer, payment_id: null, statement: "Une question." },
      });
      expect(await saying(tx, insert("support_case", other), true)).toBe("none");
      const step = (of_: string, row: Row) =>
        saying(tx, insert("support_case_event", { case_id: of_, position: 1, at: OPENED, photos: 0, ...row }));
      for (const kind of ["opened", "resolved"]) {
        const words = { text: "Des mots.", ...(kind === "resolved" ? { operator_id: of.admin } : {}) };
        expect(await step(caseId, { kind }), kind).toBe("none");
        expect(await step(caseId, { kind, ...words }), kind).toBe(REFUSED);
        expect(await step(other.id, { kind, ...words }), kind).toBe("none");
        expect(await step(other.id, { kind }), kind).toBe(REFUSED);
      }
      expect(await step(caseId, { kind: "resolved", operator_id: of.admin })).toBe(REFUSED);
      expect(await step(other.id, { kind: "resolved", text: "Des mots." })).toBe(CHECK);
      for (const kind of ["buyer_message", "support_message"])
        expect(
          await step(caseId, {
            kind,
            text: "Des mots.",
            ...(kind === "support_message" ? { operator_id: of.admin } : {}),
          }),
          kind,
        ).toBe(REFUSED);
      expect(await step(caseId, { kind: "note", text: "Des mots." })).toBe(CHECK);
      expect(await step(caseId, { kind: "note", text: "Des mots.", operator_id: of.admin })).toBe("none");

      // The shop reads that it's over, and nobody at Mon Bro decided it; any other end is an operator's.
      const dispute = recovery(of.first.id, {
        ...{
          kind: "payment_problem",
          opened_by: "buyer",
          user_id: of.buyer,
          problem: "defective",
          statement: "Cassé.",
        },
      });
      const its = side(of, dispute.id, { kind: "dispute" });
      expect(await saying(tx, all(insert("support_case", dispute), insert("branch_case", its)), true)).toBe("none");
      const ended = (of_: string, operator: string | null) =>
        saying(
          tx,
          insert("branch_case_event", {
            ...{ branch_case_id: of_, position: 1, kind: "decided", at: LATER, text: "C'est fini.", photos: 0 },
            operator_id: operator,
          }),
        );
      expect(await Promise.resolve(ended(shops, null))).toBe("none");
      expect(await ended(shops, of.admin)).toBe(REFUSED);
      expect(await ended(its.id, of.admin)).toBe("none");
      expect(await ended(its.id, null)).toBe(REFUSED);
    }),
  );
  it(
    "ends its order, which was paid, before its final price or after",
    trial(async (tx) => {
      const of = await world(tx);
      expect(await saying(tx, of.borne(of.debit), true)).toBe("none");
      const end =
        (order: string, over: Row = {}): Body =>
        (sp) =>
          sp`UPDATE app.paid_order SET version = version + 1, updated_at = ${LATER}, ${sp({
            ...{ state: "cancelled", ended_because: "payment_taken_back", ended_at: LATER },
            ...over,
          })} WHERE id = ${order}`;
      expect(await saying(tx, end(of.order))).toBe("none");
      expect(await saying(tx, end(of.order, { ended_because: "taken_back" }))).toBe(CHECK);
      const unpaid = await openOrder(tx, await terms(tx), now);
      expect(await saying(tx, end(unpaid))).toBe(CHECK);
      const { order, debit } = await paidOrder(tx, now);
      expect(await setFinalPrice(tx, order, 12_000, now)).toBe(true);
      const source = { id: debit, happenedAt: now.epochMicroseconds };
      await post(tx, debit, { kind: "payment_taken_back", amount: 15_000 }, source, now);
      expect(await saying(tx, all(of.borne(debit), end(order.id)))).toBe("none");
    }),
  );
  it(
    "ends by a job of its own",
    trial(async (tx) => {
      const job = (kind: string) =>
        saying(
          tx,
          (
            sp,
          ) => sp`INSERT INTO app.job (id, kind, subject_id, state, claims, attempts, crashes, run_at, created_at, updated_at)
                     VALUES (${id("job")}, ${kind}, ${id("cas")}, 'queued', 0, 0, 0, ${OPENED}, ${OPENED}, ${OPENED})`,
        );
      expect([await job("money_recovery.end"), await job("money_recovery.start")]).toEqual(["none", CHECK]);
    }),
  );
});

describe("a proof (0064; S07; T14, T24; FQ37, FQ40)", () => {
  /** A case of a payment taken back, an operator's note on it said to come with proofs, and uploads. */
  async function noted(tx: TransactionSql) {
    const of = await world(tx);
    const { caseId } = await opened(tx, of);
    const upload = (over: Row = {}) => {
      const pdf = (over["content_type"] ?? "application/pdf") === "application/pdf";
      const size = pdf ? {} : { width: 1200, height: 900 };
      const row = {
        ...{ id: id("upl"), merchant_id: null, uploader_id: of.admin, purpose: "studio_proof" },
        ...{ content_type: "application/pdf", byte_size: 9, status: "ready", ready_byte_size: 9, ...size },
        ...{ url_expires_at: LATER, created_at: OPENED, ready_at: OPENED, updated_at: OPENED, ...over },
      };
      return { id: row.id, put: insert("upload", row) };
    };
    const kept = async (over: Row = {}) => {
      const { id: its, put } = upload(over);
      expect(await saying(tx, put, true)).toBe("none");
      return its;
    };
    const note = (position: number, over: Row = {}) =>
      insert("support_case_event", {
        ...{ case_id: caseId, position, kind: "note", at: LATER, text: "La réponse.", photos: 0, proofs: 1 },
        ...{ operator_id: of.admin, ...over },
      });
    const proof = (uploadId: string, over: Row = {}) =>
      insert("support_case_proof", {
        ...{ upload_id: uploadId, case_id: caseId, position: 1, event_position: 1, operator_id: of.admin },
        ...{ attached_at: LATER, ...over },
      });
    return { ...of, caseId, upload, kept, note, proof };
  }
  it(
    "is a photo or a PDF of an operator's, no shop's",
    trial(async (tx) => {
      const { upload, shop } = await noted(tx);
      for (const type of ["application/pdf", "image/jpeg"])
        expect(await saying(tx, upload({ content_type: type }).put), type).toBe("none");
      expect(await saying(tx, upload({ merchant_id: shop.merchant_id }).put)).toBe(CHECK);
      // Nobody else's evidence is a PDF.
      expect(await saying(tx, upload({ purpose: "case_evidence" }).put)).toBe(CHECK);
    }),
  );
  it(
    "comes with its operator's note, on a case about money, once, and is kept",
    trial(async (tx) => {
      const { kept, note, proof, someone, caseId, buyer, first, admin } = await noted(tx);
      const mine = await kept();
      const used = async () => (await tx<[{ used: boolean }]>`SELECT app.upload_in_use(${mine}) AS used`)[0].used;
      expect(await used()).toBe(false);
      expect(await saying(tx, note(1, { proofs: 6 }))).toBe(CHECK);
      expect(await saying(tx, note(1, { kind: "taken", text: null }))).toBe(CHECK);
      expect(await saying(tx, all(note(1), note(2, { proofs: 0 })), true)).toBe("none");
      expect(await saying(tx, proof(mine, { event_position: 2 }))).toBe(REFUSED);
      const other = await someone();
      expect(await saying(tx, proof(mine, { operator_id: other }))).toBe(REFUSED);
      expect(await saying(tx, proof(await kept({ uploader_id: other })))).toBe(REFUSED);
      expect(await saying(tx, proof(await kept({ uploader_id: other }), { operator_id: other }))).toBe(REFUSED);
      const waiting = { status: "pending", ready_byte_size: null, ready_at: null };
      expect(await saying(tx, proof(await kept(waiting)))).not.toBe("none");
      const photo = { purpose: "case_evidence", content_type: "image/jpeg" };
      expect(await saying(tx, proof(await kept(photo)))).not.toBe("none");

      const elsewhere = recovery(first.id, {
        ...{ kind: "other", opened_by: "buyer", user_id: buyer, payment_id: null, statement: "Une question." },
      });
      const there = { case_id: elsewhere.id };
      const its = all(insert("support_case", elsewhere), note(1, there), proof(mine, there));
      expect(await saying(tx, its)).toBe(REFUSED);

      expect(await saying(tx, proof(mine), true)).toBe("none");
      expect(await used()).toBe(true);
      expect(await saying(tx, proof(mine, { position: 2 }))).toBe(UNIQUE);
      expect(await saying(tx, proof(await kept()))).toBe(UNIQUE);
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.support_case_proof SET position = 2 WHERE upload_id = ${mine}`,
        (sp: TransactionSql) => sp`DELETE FROM app.support_case_proof WHERE upload_id = ${mine}`,
        (sp: TransactionSql) => sp`TRUNCATE app.support_case_proof`,
      ])
        expect(await saying(tx, change)).not.toBe("none");
      // Who attached it is in the trail, with no reason to give.
      const trail = (action: string) =>
        saying(
          tx,
          (sp) => sp`INSERT INTO app.audit_event (id, occurred_at, actor_id, action, target_type, target_id, request_id)
                     VALUES (${id("aud")}, ${LATER}, ${admin}, ${action}, 'support_case', ${caseId}, ${`req_${"A".repeat(22)}`})`,
        );
      expect([await trail("support_case.add_proofs"), await trail("support_case.resolve")]).toEqual(["none", CHECK]);
    }),
  );
});
