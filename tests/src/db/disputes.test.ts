// A case about a payment and its shop's side hold the shape db/migrations/0062_disputes.sql, 0063_decisions.sql and
// 0083_reported_again.sql give them, whatever the API sends (spec §17, §19; T9, T14, T42; FQ128, FQ145;
// docs/plans/stage-4-disputes.md). Each test writes its own rows, with random ids, in a transaction that is rolled back.
// What the API writes is ../support/payment-cases.test.ts's, ../support/branch-cases.test.ts's,
// ../support/decisions.test.ts's and ../support/reported-again.test.ts's.
import { endOrder, fakeClock, lockOrder, setFinalPrice } from "@monbro/api/testing";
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

/** What an operator previewed: what giving back would move, and what else would hold the sale's money. */
const previewed = (admin: string, caseId: string, over: Row = {}): Row & { readonly id: string } => ({
  ...{ id: id("dpv"), case_id: caseId, operator_id: admin, refund_xof: 15_000, shop_loses_xof: 15_000 },
  ...{ shop_owes_xof: 0, still_held_by: [], created_at: OPENED, expires_at: LAST, ...over },
});
type Case = Readonly<Record<"admin" | "caseId" | "side" | "order", string>>;
/** The case decided as previewed, and its shop's side with it: supplied as agreed, unless `over` says otherwise. */
const decided = (of: Case, over: { preview?: Row; case?: Row; side?: Row } = {}): Body => {
  const preview = previewed(of.admin, of.caseId, over.preview);
  const [decision, at] = ["supplied_as_agreed", { state: "resolved", decided_at: LATER }];
  const made = { decision, decision_preview_id: preview.id, given_back_xof: 0 };
  return all(
    (sp) => sp`INSERT INTO app.case_decision_preview ${sp(preview)}`,
    move("support_case", of.caseId, { ...RESOLVED(of.admin), ...made, ...over.case }),
    move("branch_case", of.side, { ...at, outcome: decision, ...over.side }),
  );
};
/** The sale's end: its shop can't supply. */
const ended =
  ({ order }: Pick<Case, "order">): Body =>
  async (sp) =>
    endOrder(sp, await lockOrder(sp, order), "not_supplied", now);
/** The case decided the other way: the money given back, and the sale over. */
const givenBack = (of: Case, over: Row = {}): Body =>
  all(
    ended(of),
    decided(of, {
      case: { decision: "given_back", given_back_xof: 15_000, ...over },
      side: { outcome: "given_back", not_paid_xof: 15_000 },
    }),
  );

/** `ours`, with its buyer's case and the shop's side of it, kept. */
async function disputed(tx: TransactionSql) {
  const w = await world(tx);
  const theCase = reported(w.ours);
  const shops = side(theCase.id, w.ours);
  expect(await saying(tx, all(insert("support_case", theCase), insert("branch_case", shops)), true)).toBe("none");
  return { ...w, order: w.ours.order, caseId: theCase.id, side: shops.id };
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
    "is one at a time about the shop, beside one contested, and one about anything else, and never changes what it's about (FQ130, FQ145)",
    trial(async (tx) => {
      const { ours, theirs, caseId, ...rest } = await disputed(tx);
      const beside = (problem: string) => insert("support_case", reported(ours, { problem }));
      for (const problem of ["defective", "different", "not_supplied", "asked_more"])
        expect(await saying(tx, beside(problem)), problem).toBe(UNIQUE);
      for (const problem of ["refund_missing", "other"]) {
        expect(await saying(tx, beside(problem)), problem).toBe("none");
        expect(await saying(tx, all(beside(problem), beside("other"))), problem).toBe(UNIQUE);
      }
      for (const over of [{ problem: "different" }, { payment_id: theirs.payment }, { payment_id: null }])
        expect(await saying(tx, move("support_case", caseId, over))).toBe(REFUSED);
      const next = reported(ours, { problem: "different" });
      const opened = [insert("support_case", next), insert("branch_case", side(next.id, ours))];
      expect(await saying(tx, all(decided({ ...rest, caseId }), ...opened), true)).toBe("none");
      expect(await saying(tx, beside("asked_more"))).toBe(UNIQUE);
      // The one decided is contested, beside it.
      const appealed = { state: "appealed", appeal_statement: "Non.", appealed_at: LATER };
      const again = all(move("support_case", caseId, appealed), move("branch_case", rest.side, { state: "in_review" }));
      expect(await saying(tx, again, true)).toBe("none");
      expect(await saying(tx, beside("asked_more"))).toBe(UNIQUE);
    }),
  );
  it(
    "gives its buyer a date as a step of its own, and none once it's resolved",
    trial(async (tx) => {
      const held = await disputed(tx);
      const { admin, caseId } = held;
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
      expect(await saying(tx, move("support_case", caseId, { next_news_at: LAST }), true)).toBe("none");
      expect(await saying(tx, decided(held))).toBe(CHECK);
      expect(await saying(tx, decided(held, { case: { next_news_at: null } }))).toBe("none");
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

describe("a decision about the shop's money (0063; FQ128; T32, T54)", () => {
  it(
    "is what its operator previewed for this case, while that was good, and once",
    trial(async (tx) => {
      const { ours, theirs, ...held } = await disputed(tx);
      const of = (over: Row, more: Row = {}) => saying(tx, decided(held, { preview: over, case: more }));
      expect(await of({})).toBe("none");
      expect(await saying(tx, givenBack(held))).toBe("none");
      // Another operator's, another case's, one past its time or not made yet, and one that said nothing of this end.
      expect(await of({ operator_id: held.staff })).toBe(REFUSED);
      const other = reported(theirs);
      const beside = [insert("support_case", other), insert("branch_case", side(other.id, theirs))];
      expect(await saying(tx, all(...beside, decided(held, { preview: { case_id: other.id } })))).toBe(REFUSED);
      expect(await of({ expires_at: LATER })).toBe(REFUSED);
      expect(await of({ created_at: LAST, expires_at: "2027-01-04T11:00:00Z" })).toBe(REFUSED);
      expect(await of({ still_held_by: null })).toBe(REFUSED);
      expect(await saying(tx, givenBack(held, { given_back_xof: 14_999 }))).toBe(REFUSED);
      const unsaid = { preview: { refund_xof: null, shop_loses_xof: null } };
      const back = { decision: "given_back", given_back_xof: 0 };
      expect(await saying(tx, decided(held, { ...unsaid, case: back, side: { outcome: "given_back" } }))).toBe(REFUSED);
      expect(await of({ refund_xof: null })).toBe(CHECK);
      expect(await of({ still_held_by: ["dispute"] })).toBe("none");
      expect(await of({ still_held_by: ["loss_to_cover"] })).toBe("none");
      expect(await of({ still_held_by: ["anything"] })).toBe(CHECK);
      expect(ours.payment).toBeTypeOf("string");
    }),
  );
  it(
    "ends each case about a problem with the shop and no other, with nothing given back unless it says so",
    trial(async (tx) => {
      const { ours, ...held } = await disputed(tx);
      const { admin, caseId, side: shops } = held;
      const closed = [
        move("support_case", caseId, RESOLVED(admin)),
        move("branch_case", shops, { state: "resolved", outcome: "closed", decided_at: LATER }),
      ];
      expect(await saying(tx, all(...closed))).toBe(CHECK);
      const of = (over: Row) => saying(tx, decided(held, { case: over }));
      expect(await of({ given_back_xof: 1 })).toBe(CHECK);
      expect(await of({ product: "returned" })).toBe(CHECK);
      expect(await of({ decision_preview_id: null })).toBe(REFUSED);
      expect(await of({ outcome: "cancelled" })).toBe(CHECK);
      for (const product of ["returned", "never_received"])
        expect(await saying(tx, givenBack(held, { product })), product).toBe("none");
      expect(await saying(tx, givenBack(held, { product: "lost" }))).toBe(CHECK);
      const other = reported(ours, { problem: "other" });
      expect(await saying(tx, insert("support_case", other), true)).toBe("none");
      const preview = previewed(admin, other.id);
      const made = { decision: "supplied_as_agreed", decision_preview_id: preview.id, given_back_xof: 0 };
      expect(
        await saying(
          tx,
          all(
            (sp) => sp`INSERT INTO app.case_decision_preview ${sp(preview)}`,
            move("support_case", other.id, { ...RESOLVED(admin), ...made }),
          ),
        ),
      ).toBe(CHECK);
      expect(await saying(tx, move("support_case", other.id, RESOLVED(admin)))).toBe("none");
    }),
  );
  it(
    "is the same on both sides, and takes from the shop's share only when it's given back",
    trial(async (tx) => {
      const held = await disputed(tx);
      const of = (over: Row) => saying(tx, decided(held, { side: over }));
      expect(await of({ outcome: "given_back" })).toBe(REFUSED);
      // What the shop loses is what was previewed, and its sale is over.
      const back = { decision: "given_back", given_back_xof: 15_000 };
      const loses = (xof: number | null) => ({ case: back, side: { outcome: "given_back", not_paid_xof: xof } });
      expect(await saying(tx, all(ended(held), decided(held, loses(15_000))))).toBe("none");
      for (const xof of [14_999, null])
        expect(await saying(tx, all(ended(held), decided(held, loses(xof))))).toBe(REFUSED);
      expect(await saying(tx, decided(held, loses(15_000)))).toBe(REFUSED);
      expect(await of({ outcome: "closed" })).toBe(CHECK);
      expect(await of({ not_paid_xof: 15_000 })).toBe(CHECK);
      expect(await of({ state: "in_review" })).toBe(REFUSED);
      expect(await of({ state: "open" })).toBe(CHECK);
    }),
  );
  it(
    "found supplied as agreed, may be contested by its buyer, whose money may then go back; nothing else of it changes",
    trial(async (tx) => {
      const held = await disputed(tx);
      const { admin, caseId, side: shops } = held;
      expect(await saying(tx, decided(held), true)).toBe("none");
      const appealed = { state: "appealed", appeal_statement: "Non.", appealed_at: LATER };
      // Its shop reads that it's looked at again, at the same moment.
      expect(await saying(tx, move("support_case", caseId, appealed))).toBe(REFUSED);
      expect(await saying(tx, move("branch_case", shops, { state: "in_review" }))).toBe(REFUSED);
      expect(await saying(tx, move("branch_case", shops, { state: "appealed" }))).toBe(REFUSED);
      const again = all(move("support_case", caseId, appealed), move("branch_case", shops, { state: "in_review" }));
      expect(await saying(tx, again, true)).toBe("none");

      const answer = { appeal_answer: "Oui.", appeal_reason: "Revu.", answered_by: admin, answered_at: LAST };
      const later = { updated_at: LAST };
      const kept = [
        move("support_case", caseId, { state: "resolved", ...answer, ...later }),
        move("branch_case", shops, { state: "resolved", ...later }),
      ];
      expect(await saying(tx, all(...kept))).toBe("none");
      const backAgain = (over: Parameters<typeof decided>[1]) => all(ended(held), decided(held, over));
      const back = (over: Row = {}, preview: Row = { expires_at: "2027-01-04T11:00:00Z" }) =>
        backAgain({
          preview,
          case: {
            ...{ decision: "given_back", given_back_xof: 15_000, resolved_at: LAST, ...answer, ...later, ...over },
          },
          side: { outcome: "given_back", not_paid_xof: 15_000, decided_at: LAST, ...later },
        });
      expect(await saying(tx, back())).toBe("none");
      expect(await saying(tx, back({ resolved_at: LATER }))).toBe(REFUSED);
      expect(await saying(tx, back({ decision: "supplied_as_agreed", given_back_xof: 0 }))).toBe(REFUSED);
      // The preview that decided first decides nothing more.
      const [first] = await tx<{ decision_preview_id: string }[]>`
        SELECT decision_preview_id FROM app.support_case WHERE id = ${caseId}`;
      const reused = { decision_preview_id: first?.decision_preview_id, resolved_at: "2027-01-04T09:30:00Z" };
      expect(await saying(tx, back({ ...reused, answered_at: "2027-01-04T09:30:00Z" }))).toBe(REFUSED);
    }),
  );
  it(
    "given back, may be contested by its shop, whose appeal is on its side alone; nothing of the decision changes",
    trial(async (tx) => {
      const held = await disputed(tx);
      const { admin, caseId, side: shops } = held;
      expect(await saying(tx, givenBack(held), true)).toBe("none");
      const on = (over: Row) => move("branch_case", shops, over);
      expect(await saying(tx, on({ state: "in_review" }))).toBe(REFUSED);
      expect(await saying(tx, on({ state: "appealed", not_paid_xof: 1 }))).toBe(REFUSED);
      expect(await saying(tx, on({ state: "appealed" }), true)).toBe("none");
      // It holds no money: another case of the same sale may be looked at beside it.
      const beside = reported(held.ours, { problem: "different" });
      const other = [insert("support_case", beside), insert("branch_case", side(beside.id, held.ours))];
      expect(await saying(tx, all(...other))).toBe("none");
      const twice = side(beside.id, held.ours);
      expect(await saying(tx, all(...other, insert("branch_case", twice)))).toBe(UNIQUE);
      for (const over of [{ state: "in_review" }, { state: "open" }])
        expect(await saying(tx, on(over))).not.toBe("none");
      expect(await saying(tx, on({ state: "resolved" }))).toBe("none");
      // Its buyer may contest theirs too, whatever the shop does.
      const appealed = { state: "appealed", appeal_statement: "Non.", appealed_at: LATER };
      expect(await saying(tx, move("support_case", caseId, appealed), true)).toBe("none");
      const answer = { appeal_answer: "Oui.", appeal_reason: "Revu.", answered_by: admin, answered_at: LATER };
      expect(await saying(tx, move("support_case", caseId, { state: "resolved", ...answer }))).toBe("none");
      const changed = { ...answer, state: "resolved", resolution_message: "Autre.", resolved_at: LATER };
      expect(await saying(tx, move("support_case", caseId, changed))).toBe(REFUSED);
    }),
  );
  it(
    "leaves its previews as they were made",
    trial(async (tx) => {
      const { admin, caseId } = await disputed(tx);
      const preview = previewed(admin, caseId);
      expect(await saying(tx, (sp) => sp`INSERT INTO app.case_decision_preview ${sp(preview)}`, true)).toBe("none");
      for (const change of [
        (sp: TransactionSql) => sp`UPDATE app.case_decision_preview SET refund_xof = 1 WHERE id = ${preview.id}`,
        (sp: TransactionSql) => sp`DELETE FROM app.case_decision_preview WHERE id = ${preview.id}`,
        (sp: TransactionSql) => sp`TRUNCATE app.case_decision_preview CASCADE`,
      ])
        expect(await saying(tx, change)).not.toBe("none");
      const early = previewed(admin, caseId, { expires_at: OPENED });
      expect(await saying(tx, (sp) => sp`INSERT INTO app.case_decision_preview ${sp(early)}`)).toBe(CHECK);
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
      const held = await disputed(tx);
      const { admin, caseId, side: shops } = held;
      const reviewed = { state: "in_review" };
      const taken = { ...reviewed, assignee_id: admin };
      expect(await saying(tx, move("branch_case", shops, reviewed))).toBe(REFUSED);
      expect(await saying(tx, move("support_case", caseId, taken))).toBe(REFUSED);
      expect(
        await saying(tx, all(move("support_case", caseId, taken), move("branch_case", shops, reviewed)), true),
      ).toBe("none");
      const agreed = { state: "resolved", outcome: "supplied_as_agreed", decided_at: LATER };
      expect(await saying(tx, move("branch_case", shops, agreed))).toBe(REFUSED);
      const alone = { ...held, side: "bca_none" };
      expect(await saying(tx, decided(alone))).toBe(REFUSED);
      expect(await saying(tx, decided(held), true)).toBe("none");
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
        // Its end alone may be nobody's, for a payment taken back (0064), and never the shop's.
        expect(await step(kind, { ...seller, text: "Bonjour." }), kind).toBe(kind === "decided" ? REFUSED : CHECK);
      }
      expect(await step("answer", { ...seller, text: "Oui." })).toBe("none");
      expect(await step("answer", { ...seller, photos: 1 })).toBe("none");
      expect(await step("answer", seller)).toBe(CHECK);
      expect(await step("answer", { ...operator, text: "Oui." })).toBe(CHECK);
      // Looked at again names nobody (T9); its appeal is the shop's, and its answer Mon Bro's (0063).
      expect(await step("reopened")).toBe("none");
      for (const over of [operator, seller, { text: "Le client conteste." }])
        expect(await step("reopened", over)).toBe(CHECK);
      expect(await step("appealed", { ...seller, text: "Non." })).toBe("none");
      for (const over of [seller, { ...operator, text: "Non." }, { ...seller, text: "Non.", photos: 1 }])
        expect(await step("appealed", over)).toBe(CHECK);
      expect(await step("appeal_answered", { ...operator, text: "Non." })).toBe("none");
      for (const over of [operator, { ...seller, text: "Non." }])
        expect(await step("appeal_answered", over)).toBe(CHECK);
      const twice = (kind: string, over: Row) =>
        saying(
          tx,
          all(
            ...[1, 2].map((position) =>
              insert("branch_case_event", { branch_case_id: shops, position, kind, at: LATER, photos: 0, ...over }),
            ),
          ),
        );
      for (const [kind, over] of [
        ["opened", {}],
        ["reopened", {}],
        ["appealed", { ...seller, text: "Non." }],
        ["appeal_answered", { ...operator, text: "Non." }],
      ] as const)
        expect(await twice(kind, over), kind).toBe(UNIQUE);
      expect(await twice("decided", { ...operator, text: "C'est décidé." })).toBe("none");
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
