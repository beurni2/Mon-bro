// A case about a payment and its shop's side hold the shape db/migrations/0062_disputes.sql gives them, whatever the API
// sends (spec §17, §19; T9, T14, T42; FQ128; docs/plans/stage-4-disputes.md). Each test writes its own rows, with random
// ids, in a transaction that is rolled back. What the API writes is ../support/payment-cases.test.ts's and
// ../support/branch-cases.test.ts's.
import { fakeClock, setFinalPrice } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { OPENED, paidOrder } from "../money/orders.ts";
import { newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN = "23503";
const REFUSED = "23000";
const now = fakeClock(OPENED).peek();
const LATER = "2027-01-04T09:00:00Z";
const LAST = "2027-01-04T10:00:00Z";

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
const reference = () => `D4M7-${"ABCDEFGHJKLMNPQRSTUVWXYZ"[(drawn += 1) % 24] ?? "A"}${"23456789"[drawn % 8] ?? "2"}QX`;

const insert =
  (
    table: "support_case" | "branch_case" | "branch_case_event" | "branch_case_photo" | "support_case_photo",
    row: Row,
  ) =>
  (sp: TransactionSql) =>
    sp`INSERT INTO app.${sp(table)} ${sp(row)}`;
const all =
  (...bodies: readonly Body[]): Body =>
  async (sp) => {
    for (const body of bodies) await body(sp);
  };

/** Two sales of 15 000 with their final price, each at a shop of its own, and the payment of each. */
async function world(tx: TransactionSql) {
  await newBooks(tx);
  const sale = async () => {
    const { order } = await paidOrder(tx, now);
    await setFinalPrice(tx, order, 15_000, now);
    const payment = id("pay");
    await tx`
      INSERT INTO app.payment (id, reference, order_id, provider, environment, simulated, state, started_at, version, updated_at)
      VALUES (${payment}, ${reference()}, ${order.id}, 'simulated', 'simulation', true, 'pending', ${OPENED}, 1, ${OPENED})`;
    const [at] = await tx<[{ buyer: string; branch_id: string; merchant_id: string }]>`
      SELECT o.user_id AS buyer, o.branch_id, b.merchant_id
      FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${order.id}`;
    return {
      order: order.id,
      payment,
      buyer: at.buyer,
      shop: { branch_id: at.branch_id, merchant_id: at.merchant_id },
    };
  };
  const someone = async () => {
    const user = id("usr");
    await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${user}, 1, ${OPENED}, ${OPENED})`;
    return user;
  };
  const [ours, theirs] = [await sale(), await sale()];
  return { ours, theirs, admin: await someone(), staff: await someone(), someone };
}
type World = Awaited<ReturnType<typeof world>>;
type Sale = World["ours"];

const OPEN = { state: "open", version: 1, opened_at: OPENED, updated_at: OPENED };
/** A buyer's case about what they paid, as it's opened. */
const reported = (sale: Sale, over: Row = {}): Row & { readonly id: string } => ({
  id: id("cas"),
  reference: reference(),
  user_id: sale.buyer,
  opened_by: "buyer",
  kind: "payment_problem",
  payment_id: sale.payment,
  problem: "defective",
  statement: "Il ne marche pas.",
  ...OPEN,
  ...over,
});
/** A case a shop opens. */
const shopsOwn = (staff: string, over: Row = {}): Row & { readonly id: string } => ({
  id: id("cas"),
  reference: reference(),
  opened_by: "shop",
  opener_id: staff,
  kind: "shop_sale",
  statement: "Le client dit avoir payé plus.",
  ...OPEN,
  ...over,
});
/** The shop's side of a case. */
const side = (caseId: string, sale: Sale, over: Row = {}): Row & { readonly id: string } => ({
  id: id("bca"),
  reference: reference(),
  case_id: caseId,
  ...sale.shop,
  kind: "dispute",
  order_id: sale.order,
  ...OPEN,
  ...over,
});
const RESOLVED = (admin: string) => ({
  ...{ state: "resolved", outcome: "closed", resolution_message: "C'est réglé.", resolution_reason: "Vérifié." },
  ...{ resolved_by: admin, resolved_at: LATER },
});
const move =
  (table: "support_case" | "branch_case", of: string, over: Row): Body =>
  (sp) =>
    sp`UPDATE app.${sp(table)} SET ${sp({ updated_at: LATER, ...over })}, version = version + 1 WHERE id = ${of}`;

/** `ours`, with its buyer's case and the shop's side of it, kept. */
async function disputed(tx: TransactionSql) {
  const w = await world(tx);
  const theCase = reported(w.ours);
  const shops = side(theCase.id, w.ours);
  expect(await saying(tx, all(insert("support_case", theCase), insert("branch_case", shops)), true)).toBe("none");
  return { ...w, caseId: theCase.id, side: shops.id };
}

describe("a case about a payment (0062; spec §17)", () => {
  it(
    "is its buyer's, about a payment of their own, with what's wrong, and nothing else's",
    trial(async (tx) => {
      const { ours, theirs, admin } = await world(tx);
      const open = (over: Row) => {
        const theCase = reported(ours, over);
        const about = ["not_supplied", "asked_more", "defective", "different"].includes(String(theCase["problem"]));
        return saying(
          tx,
          all(insert("support_case", theCase), ...(about ? [insert("branch_case", side(theCase.id, ours))] : [])),
        );
      };
      for (const problem of [
        "not_confirmed",
        "refund_missing",
        "not_supplied",
        "asked_more",
        "defective",
        "different",
        "other",
      ])
        expect(await open({ problem }), problem).toBe("none");
      expect(await open({ problem: "anything" })).toBe(CHECK);
      expect(await open({ problem: null })).toBe(CHECK);
      expect(await open({ payment_id: null })).toBe(CHECK);
      expect(await open({ opened_by: "studio", opener_id: admin, problem: "other" })).toBe(CHECK);
      expect(await open({ payment_id: theirs.payment, problem: "other" })).toBe(REFUSED);
      expect(await open({ user_id: theirs.buyer, problem: "other" })).toBe(REFUSED);
      expect(await open({ next_news_at: LATER, problem: "other" })).toBe(REFUSED);
      // What only a case about a payment has.
      expect(await open({ kind: "other", problem: "other" })).toBe(CHECK);
      expect(await open({ kind: "other", payment_id: null, problem: null })).toBe("none");
    }),
  );
  it(
    "is one at a time about the shop and one about anything else, and never changes what it's about (FQ130)",
    trial(async (tx) => {
      const { ours, theirs, admin, caseId, side: shops } = await disputed(tx);
      const beside = (problem: string) => insert("support_case", reported(ours, { problem }));
      for (const problem of ["defective", "different", "not_supplied", "asked_more"])
        expect(await saying(tx, beside(problem)), problem).toBe(UNIQUE);
      for (const problem of ["refund_missing", "other"]) {
        expect(await saying(tx, beside(problem)), problem).toBe("none");
        expect(await saying(tx, all(beside(problem), beside("other"))), problem).toBe(UNIQUE);
      }
      for (const over of [{ problem: "different" }, { payment_id: theirs.payment }, { payment_id: null }])
        expect(await saying(tx, move("support_case", caseId, over))).toBe(REFUSED);
      const ended = [
        move("support_case", caseId, RESOLVED(admin)),
        move("branch_case", shops, { state: "resolved", outcome: "closed", decided_at: LATER }),
      ];
      const next = reported(ours, { problem: "different" });
      const opened = [insert("support_case", next), insert("branch_case", side(next.id, ours))];
      expect(await saying(tx, all(...ended, ...opened))).toBe("none");
    }),
  );
  it(
    "gives its buyer a date as a step of its own, and none once it's resolved",
    trial(async (tx) => {
      const { admin, caseId, side: shops } = await disputed(tx);
      const step = (over: Row): Body => {
        const row = { case_id: caseId, position: 1, at: LATER, photos: 0, operator_id: admin, ...over };
        return (sp) => sp`INSERT INTO app.support_case_event ${sp(row)}`;
      };
      const promised = { kind: "news_promised", next_news_at: LAST };
      expect(await saying(tx, step(promised))).toBe("none");
      expect(await saying(tx, step({ kind: "news_promised" }))).toBe(CHECK);
      expect(await saying(tx, step({ ...promised, text: "Demain." }))).toBe(CHECK);
      expect(await saying(tx, step({ ...promised, operator_id: null }))).toBe(CHECK);
      expect(await saying(tx, step({ kind: "note", text: "Vu.", next_news_at: LAST }))).toBe(CHECK);
      const over = move("branch_case", shops, { state: "resolved", outcome: "closed", decided_at: LATER });
      const resolved = move("support_case", caseId, RESOLVED(admin));
      expect(await saying(tx, move("support_case", caseId, { next_news_at: LAST }), true)).toBe("none");
      expect(await saying(tx, all(resolved, over))).toBe(CHECK);
      expect(
        await saying(tx, all(move("support_case", caseId, { ...RESOLVED(admin), next_news_at: null }), over)),
      ).toBe("none");
    }),
  );
});

describe("a case a shop opens (0062; M19)", () => {
  it(
    "has no buyer, and someone at the shop who opened it",
    trial(async (tx) => {
      const { ours, staff } = await world(tx);
      const open = (over: Row, sides: Row = {}) => {
        const theCase = shopsOwn(staff, over);
        return saying(
          tx,
          all(
            insert("support_case", theCase),
            insert("branch_case", side(theCase.id, ours, { kind: "sale", ...sides })),
          ),
        );
      };
      expect(await open({})).toBe("none");
      expect(await open({ kind: "shop_restriction" }, { kind: "restriction", order_id: null })).toBe("none");
      expect(await open({ user_id: ours.buyer })).toBe(CHECK);
      expect(await open({ opener_id: null })).toBe(CHECK);
      expect(await open({ kind: "other" })).toBe(CHECK);
      // Its side is about the same thing.
      expect(await open({}, { kind: "restriction", order_id: null })).toBe(REFUSED);
      expect(await open({ kind: "shop_restriction" }, { kind: "sale" })).toBe(REFUSED);
      const alone = reported(ours, { kind: "shop_sale", payment_id: null, problem: null });
      expect(await saying(tx, insert("support_case", alone))).toBe(CHECK);
    }),
  );
  it(
    "has nothing written to a buyer it doesn't have, nor a photo of one's",
    trial(async (tx) => {
      const { ours, staff, admin } = await world(tx);
      const theCase = shopsOwn(staff);
      const shops = side(theCase.id, ours, { kind: "sale" });
      expect(await saying(tx, all(insert("support_case", theCase), insert("branch_case", shops)), true)).toBe("none");
      const step = (kind: string, over: Row = {}): Body => {
        const row = {
          case_id: theCase.id,
          position: 1,
          kind,
          at: LATER,
          photos: 0,
          operator_id: admin,
          text: "Vu.",
          ...over,
        };
        return (sp) => sp`INSERT INTO app.support_case_event ${sp(row)}`;
      };
      expect(await saying(tx, step("note"))).toBe("none");
      expect(await saying(tx, step("support_message"))).toBe(REFUSED);
      expect(await saying(tx, step("news_promised", { text: null, next_news_at: LAST }))).toBe(REFUSED);
    }),
  );
});

describe("a shop's side (0062; T9, T42)", () => {
  it(
    "is there from the start for a problem with the shop, so its money is held, and for no other (T42)",
    trial(async (tx) => {
      const { ours, theirs, staff } = await world(tx);
      expect(await saying(tx, insert("support_case", reported(ours)))).toBe(REFUSED);
      expect(await saying(tx, insert("support_case", shopsOwn(staff)))).toBe(REFUSED);
      const other = reported(ours, { problem: "other" });
      expect(await saying(tx, all(insert("support_case", other), insert("branch_case", side(other.id, ours))))).toBe(
        REFUSED,
      );
      const mine = reported(ours);
      const open = (over: Row) =>
        saying(tx, all(insert("support_case", mine), insert("branch_case", side(mine.id, ours, over))));
      expect(await open({})).toBe("none");
      expect(await open({ order_id: theirs.order })).toBe(REFUSED);
      expect(await open(theirs.shop)).toBe(REFUSED);
      expect(await open({ merchant_id: theirs.shop.merchant_id })).toBe(FOREIGN);
      expect(await open({ order_id: null })).toBe(REFUSED);
      expect(await open({ kind: "sale" })).toBe(REFUSED);
      expect(await open({ state: "in_review" })).toBe(REFUSED);
      expect(await open({ asked_at: OPENED })).toBe(REFUSED);
    }),
  );
  it(
    "moves and ends with its case, never one without the other",
    trial(async (tx) => {
      const { admin, caseId, side: shops } = await disputed(tx);
      const reviewed = { state: "in_review" };
      const taken = { ...reviewed, assignee_id: admin };
      expect(await saying(tx, move("branch_case", shops, reviewed))).toBe(REFUSED);
      expect(await saying(tx, move("support_case", caseId, taken))).toBe(REFUSED);
      expect(
        await saying(tx, all(move("support_case", caseId, taken), move("branch_case", shops, reviewed)), true),
      ).toBe("none");
      const closed = { state: "resolved", outcome: "closed", decided_at: LATER };
      expect(await saying(tx, move("branch_case", shops, closed))).toBe(REFUSED);
      expect(await saying(tx, move("support_case", caseId, RESOLVED(admin)))).toBe(REFUSED);
      const both = all(move("support_case", caseId, RESOLVED(admin)), move("branch_case", shops, closed));
      expect(await saying(tx, both, true)).toBe("none");
      // Its decision stays, and what it's about.
      for (const over of [{ state: "open", outcome: null, decided_at: null }, { decided_at: LAST }])
        expect(await saying(tx, move("branch_case", shops, { updated_at: LAST, ...over }))).toBe(REFUSED);
    }),
  );
  it(
    "keeps what it's about, one version at a time, and is never taken away",
    trial(async (tx) => {
      const { theirs, side: shops } = await disputed(tx);
      for (const over of [
        { reference: reference() },
        { order_id: theirs.order },
        { kind: "sale" },
        { opened_at: LATER },
      ])
        expect(await saying(tx, move("branch_case", shops, over))).toBe(REFUSED);
      expect(await saying(tx, (sp) => sp`UPDATE app.branch_case SET updated_at = ${LATER} WHERE id = ${shops}`)).toBe(
        REFUSED,
      );
      expect(await saying(tx, (sp) => sp`DELETE FROM app.branch_case WHERE id = ${shops}`)).not.toBe("none");
      expect(await saying(tx, (sp) => sp`TRUNCATE app.branch_case CASCADE`)).not.toBe("none");
      expect(await saying(tx, move("branch_case", shops, { asked_at: LATER }))).toBe("none");
      expect(await saying(tx, move("branch_case", shops, { asked_at: LATER, answered_at: LAST }))).toBe("none");
      expect(await saying(tx, move("branch_case", shops, { answered_at: LAST }))).toBe(CHECK);
      expect(await saying(tx, move("branch_case", shops, { asked_at: LAST, answered_at: LATER }))).toBe(CHECK);
    }),
  );
  it(
    "is one of each kind for a sale, and one for a restriction, while it isn't resolved",
    trial(async (tx) => {
      const { ours, staff } = await disputed(tx);
      const open = (kind: "sale" | "restriction") => {
        const theCase = shopsOwn(staff, { kind: `shop_${kind}` });
        const about = kind === "sale" ? { kind } : { kind, order_id: null };
        return all(insert("support_case", theCase), insert("branch_case", side(theCase.id, ours, about)));
      };
      // A customer's report never waits for the shop's own, nor hides it.
      for (const kind of ["sale", "restriction"] as const) {
        expect(await saying(tx, open(kind)), kind).toBe("none");
        expect(await saying(tx, all(open(kind), open(kind))), kind).toBe(UNIQUE);
      }
    }),
  );
  it(
    "is about a sale only once it has its final price",
    trial(async (tx) => {
      const { ours, staff } = await world(tx);
      const { order } = await paidOrder(tx, now);
      const [at] = await tx<[Sale["shop"]]>`
        SELECT o.branch_id, b.merchant_id FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id WHERE o.id = ${order.id}`;
      const theCase = shopsOwn(staff);
      const unpriced = side(theCase.id, { ...ours, order: order.id, shop: at }, { kind: "sale" });
      expect(await saying(tx, all(insert("support_case", theCase), insert("branch_case", unpriced)))).toBe(REFUSED);
    }),
  );
});

describe("the shop's steps and photos (0062; T9, T14)", () => {
  it(
    "say who acted: someone at the shop for its words, an operator for Mon Bro's, and nobody for a dispute's opening",
    trial(async (tx) => {
      const { admin, staff, side: shops } = await disputed(tx);
      const step = (kind: string, over: Row = {}) =>
        saying(
          tx,
          insert("branch_case_event", { branch_case_id: shops, position: 1, kind, at: LATER, photos: 0, ...over }),
        );
      const [operator, seller] = [{ operator_id: admin }, { staff_id: staff }];
      expect(await step("opened")).toBe("none");
      expect(await step("opened", { ...seller, text: "Bonjour." })).toBe("none");
      expect(await step("opened", { text: "Le client écrit." })).toBe(CHECK);
      expect(await step("opened", operator)).toBe(CHECK);
      expect(await step("taken", operator)).toBe("none");
      expect(await step("taken", { ...operator, text: "Vu." })).toBe(CHECK);
      for (const kind of ["question", "message", "decided"]) {
        expect(await step(kind, { ...operator, text: "Bonjour." }), kind).toBe("none");
        expect(await step(kind, operator), kind).toBe(CHECK);
        expect(await step(kind, { ...seller, text: "Bonjour." }), kind).toBe(CHECK);
      }
      expect(await step("answer", { ...seller, text: "Oui." })).toBe("none");
      expect(await step("answer", { ...seller, photos: 1 })).toBe("none");
      expect(await step("answer", seller)).toBe(CHECK);
      expect(await step("answer", { ...operator, text: "Oui." })).toBe(CHECK);
      const kept = insert("branch_case_event", {
        branch_case_id: shops,
        position: 1,
        kind: "opened",
        at: LATER,
        photos: 0,
      });
      expect(await saying(tx, kept, true)).toBe("none");
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.branch_case_event SET at = ${LAST} WHERE branch_case_id = ${shops}`,
        (sp: TransactionSql) => sp`DELETE FROM app.branch_case_event WHERE branch_case_id = ${shops}`,
      ])
        expect(await saying(tx, change)).not.toBe("none");
    }),
  );
  it(
    "are its own shop's photos, each ready and shown once; neither side can show the other's, and retention keeps them",
    trial(async (tx) => {
      const { ours, theirs, staff, caseId, side: shops } = await disputed(tx);
      const photo = async (uploader: string, merchant: string | null, over: Row = {}) => {
        const made = id("upl");
        await tx`INSERT INTO app.upload ${tx({
          ...{
            id: made,
            merchant_id: merchant,
            uploader_id: uploader,
            purpose: "case_evidence",
            content_type: "image/jpeg",
          },
          ...{ byte_size: 120_000, status: "ready", ready_byte_size: 98_000, width: 1200, height: 900 },
          ...{ url_expires_at: LATER, created_at: OPENED, ready_at: OPENED, updated_at: OPENED, ...over },
        })}`;
        return made;
      };
      const { merchant_id: merchant } = ours.shop;
      const step = { branch_case_id: shops, position: 1, kind: "answer", at: LATER, photos: 1, staff_id: staff };
      expect(await saying(tx, insert("branch_case_event", step), true)).toBe("none");
      const opened = {
        case_id: caseId,
        position: 2,
        kind: "opened",
        at: LATER,
        photos: 1,
        text: "Voici.",
        operator_id: null,
      };
      await tx`INSERT INTO app.support_case_event ${tx(opened)}`;
      const shows = (upload: string, over: Row = {}) =>
        insert("branch_case_photo", {
          ...{ upload_id: upload, merchant_id: merchant, branch_case_id: shops, position: 1, event_position: 1 },
          ...{ attached_at: LATER, ...over },
        });
      const buyers = (upload: string) =>
        insert("support_case_photo", {
          case_id: caseId,
          upload_id: upload,
          position: 1,
          event_position: 2,
          attached_at: LATER,
        });

      const mine = await photo(staff, merchant);
      const customers = await photo(ours.buyer, null);
      expect(await saying(tx, shows(mine))).toBe("none");
      expect(await saying(tx, buyers(customers))).toBe("none");
      expect(await saying(tx, shows(customers))).not.toBe("none");
      expect(await saying(tx, buyers(mine))).toBe(REFUSED);
      expect(await saying(tx, buyers(await photo(ours.buyer, merchant)))).toBe(REFUSED);
      const elsewhere = await photo(staff, theirs.shop.merchant_id);
      expect(await saying(tx, shows(elsewhere))).toBe(FOREIGN);
      expect(await saying(tx, shows(elsewhere, { merchant_id: theirs.shop.merchant_id }))).toBe(FOREIGN);
      const pending = { status: "pending", ready_byte_size: null, width: null, height: null, ready_at: null };
      expect(await saying(tx, shows(await photo(staff, merchant, pending)))).not.toBe("none");
      expect(await saying(tx, shows(await photo(staff, merchant, { purpose: "branch_photo" })))).not.toBe("none");
      expect(await saying(tx, all(shows(mine), shows(mine, { position: 2 })))).toBe(UNIQUE);

      const used = async (upload: string) =>
        (await tx<[{ used: boolean }]>`SELECT app.upload_in_use(${upload}) AS used`)[0].used;
      expect(await used(mine)).toBe(false);
      expect(await saying(tx, shows(mine), true)).toBe("none");
      expect(await used(mine)).toBe(true);
      expect(await saying(tx, (sp) => sp`DELETE FROM app.branch_case_photo WHERE upload_id = ${mine}`)).not.toBe(
        "none",
      );
    }),
  );
});
