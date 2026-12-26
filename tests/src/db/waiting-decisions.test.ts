// A decision that waits for the partner's word on a payout, and the case it ends, hold the shape
// db/migrations/0069_waiting_decisions.sql gives them, whatever the API sends (spec §16, §17, §19; T9, T24, T34, T43; F14;
// FQ128; ADR-077; docs/plans/stage-4-paid-decisions.md section 8). Each test writes its own rows, with random ids, in a
// transaction that is rolled back. What the server writes is ../support/waiting-decisions.test.ts's.
import { fakeClock, giveBack, lockOrder } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { reported, type Row } from "../money/debt-rows.ts";
import { OPENED, paidOrder } from "../money/orders.ts";
import { reference } from "../money/payout-rows.ts";
import { newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const REFUSED = "23000";
/** Read, decided a minute later, and applied once the partner had said. */
const READ = "2027-01-04T09:00:00Z";
const DECIDED = "2027-01-04T09:01:00Z";
const EXPIRES = "2027-01-04T09:10:00Z";
const APPLIED = "2027-01-04T15:00:00Z";
const WORDS = { product: "returned", message: "Votre argent vous est rendu.", reason: "Photos vérifiées." };
const TO_SHOP = "Le ventilateur ne marche pas.";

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

interface About {
  readonly order: string;
  readonly caseId: string;
  readonly operator: string;
}
/** A sale reported to Studio, about its shop, and an operator. */
async function reportedSale(tx: TransactionSql, problem = "defective"): Promise<About> {
  await newBooks(tx);
  const { order, debit } = await paidOrder(tx, fakeClock(OPENED).peek());
  const [at] = await tx<[{ branch: string; merchant: string }]>`
    SELECT b.id AS branch, b.merchant_id AS merchant FROM app.paid_order o JOIN app.branch b ON b.id = o.branch_id
    WHERE o.id = ${order.id}`;
  const side = {
    ...{ id: id("bca"), reference: reference(), branch_id: at.branch, merchant_id: at.merchant, kind: "dispute" },
    ...{ order_id: order.id, state: "open", version: 1, opened_at: OPENED, updated_at: OPENED },
  };
  const { caseId } = await reported(tx, { order: order.id, debit }, problem, problem === "other" ? undefined : side);
  const operator = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${operator}, 1, ${OPENED}, ${OPENED})`;
  return { order: order.id, caseId, operator };
}
/** The steps' place in their case. */
let position = 8;
/** What its operator read, that waits for the partner's word unless `over` says otherwise. */
const previewRow = ({ caseId, operator }: About, over: Row = {}): Row & { readonly id: string } => ({
  ...{ id: id("dpv"), case_id: caseId, operator_id: operator, refund_xof: 15_000, shop_loses_xof: 0 },
  ...{
    shop_owes_xof: 15_000,
    waits_for_payout: true,
    still_held_by: "{}",
    created_at: READ,
    expires_at: EXPIRES,
    ...over,
  },
});
const previews =
  (row: Row): Body =>
  (sp) =>
    sp`INSERT INTO app.case_decision_preview ${sp(row)}`;
/** The decision recorded from it. */
const records =
  ({ caseId }: Pick<About, "caseId">, preview: { readonly id: string }, over: Row = {}): Body =>
  (sp) =>
    sp`INSERT INTO app.waiting_decision ${sp({
      ...{ case_id: caseId, preview_id: preview.id, shop_message: TO_SHOP, ...WORDS },
      ...{ decided_at: DECIDED, ...over },
    })}`;
const changes =
  ({ caseId }: Pick<About, "caseId">, over: Row): Body =>
  (sp) =>
    sp`UPDATE app.waiting_decision SET ${sp(over)} WHERE case_id = ${caseId}`;
const moves =
  ({ caseId }: Pick<About, "caseId">, over: Row): Body =>
  (sp) =>
    sp`UPDATE app.support_case SET ${sp({ updated_at: APPLIED, ...over })}, version = version + 1 WHERE id = ${caseId}`;
/**
 * The case ended as `over` says, with its shop's side in the words `toShop`, from a preview of that moment; given back,
 * the money goes too.
 */
const ends =
  (about: About, over: Row = {}, preview: Row = {}, toShop: string = TO_SHOP): Body =>
  async (sp) => {
    const read = { waits_for_payout: false, shop_owes_xof: 0, created_at: APPLIED, expires_at: "2027-01-04T15:10:00Z" };
    const row = previewRow(about, { ...read, ...preview });
    await previews(row)(sp);
    const outcome = over["decision"] ?? "given_back";
    if (outcome === "given_back")
      await giveBack(sp, await lockOrder(sp, about.order), about.caseId, fakeClock(APPLIED).peek());
    const { product, message, reason } = WORDS;
    await moves(about, {
      ...{ state: "resolved", outcome: "closed", decision: "given_back", decision_preview_id: row.id, product },
      ...{ given_back_xof: 15_000, resolution_message: message, resolution_reason: reason },
      ...{ resolved_by: about.operator, resolved_at: APPLIED, ...over },
    })(sp);
    await sp`UPDATE app.branch_case SET ${sp({ state: "resolved", outcome, decided_at: APPLIED, updated_at: APPLIED })},
                    version = version + 1 WHERE case_id = ${about.caseId}`;
    await sp`INSERT INTO app.branch_case_event (branch_case_id, position, kind, at, text, photos, operator_id)
             SELECT id, ${(position += 1)}, 'decided', ${APPLIED}, ${toShop}, 0, ${about.operator}
             FROM app.branch_case WHERE case_id = ${about.caseId}`;
  };
const applied = (about: Pick<About, "caseId">, at = APPLIED): Body => changes(about, { applied_at: at });
const steps =
  ({ caseId, operator }: About, over: Row = {}): Body =>
  (sp) =>
    sp`INSERT INTO app.support_case_event ${sp({
      ...{ case_id: caseId, position: (position += 1), kind: "decision_recorded", at: DECIDED, photos: 0 },
      ...{ text: WORDS.message, operator_id: operator, ...over },
    })}`;

/** One recorded already. */
async function waiting(tx: TransactionSql) {
  const about = await reportedSale(tx);
  const preview = previewRow(about);
  expect(await saying(tx, all(previews(preview), records(about, preview), steps(about)), true)).toBe("none");
  return { ...about, preview };
}

describe("a preview that waits for a payout (app.case_decision_preview; T43)", () => {
  it(
    "takes nothing out of the shop's share, and says what the shop would owe",
    trial(async (tx) => {
      const about = await reportedSale(tx);
      const refused = (over: Row) => saying(tx, previews(previewRow(about, over)));
      expect(await refused({})).toBe("none");
      expect(await refused({ shop_loses_xof: 10_000, shop_owes_xof: 0 })).toBe(CHECK);
      expect(await refused({ refund_xof: null, shop_loses_xof: null, shop_owes_xof: 0 })).toBe(CHECK);
      const silent: Record<string, unknown> = { ...previewRow(about) };
      delete silent["shop_owes_xof"];
      expect(await saying(tx, previews(silent))).toBe("23502");
    }),
  );
});

describe("a decision that waits (app.waiting_decision; T24, T43)", () => {
  it(
    "is recorded from a preview that waits, while it's good, on a case about its shop that nothing decided",
    trial(async (tx) => {
      const about = await reportedSale(tx);
      const recorded = (read: Row = {}, over: Row = {}) => {
        const preview = previewRow(about, read);
        return saying(tx, all(previews(preview), records(about, preview, over)));
      };
      expect(await recorded()).toBe("none");
      expect(await recorded({ waits_for_payout: false })).toBe(REFUSED);
      expect(await recorded({}, { decided_at: OPENED })).toBe(REFUSED);
      expect(await recorded({}, { decided_at: EXPIRES })).toBe(REFUSED);
      expect(await recorded({}, { applied_at: DECIDED })).toBe(REFUSED);
      for (const over of [{ message: "" }, { shop_message: " bord" }, { reason: "" }, { product: "sold" }])
        expect([over, await recorded({}, over)]).toEqual([over, CHECK]);
      expect(await recorded({}, { product: null })).toBe("none");
      // Another case's preview says nothing of this one.
      const other = await reportedSale(tx);
      const theirs = previewRow(other);
      expect(await saying(tx, all(previews(theirs), records(about, theirs)))).toBe("23503");
      const plain = await reportedSale(tx, "other");
      const its = previewRow(plain);
      expect(await saying(tx, all(previews(its), records(plain, its)))).toBe(REFUSED);
      // Ended, it has nothing left to decide.
      const preview = previewRow(about);
      expect(await saying(tx, all(ends(about), previews(preview), records(about, preview)))).toBe(REFUSED);
    }),
  );
  it(
    "is one a case, and is kept as it was made",
    trial(async (tx) => {
      const about = await waiting(tx);
      const second = previewRow(about);
      expect(await saying(tx, all(previews(second), records(about, second)))).toBe(UNIQUE);
      expect(await saying(tx, (sp) => sp`DELETE FROM app.waiting_decision`)).toBe(REFUSED);
      expect(await saying(tx, (sp) => sp`TRUNCATE app.waiting_decision`)).toBe(REFUSED);
      for (const over of [
        ...[{ message: "Autre chose." }, { shop_message: "Autre chose." }, { reason: "Autre." }, { product: null }],
        ...[{ decided_at: READ }, { applied_at: null }],
      ])
        expect([over, await saying(tx, changes(about, over))]).toEqual([over, REFUSED]);
    }),
  );
  it(
    "ends its case in the same words, by the same operator, at that moment; and nothing else ends it",
    trial(async (tx) => {
      const about = await waiting(tx);
      expect(await saying(tx, all(ends(about), applied(about)))).toBe("none");
      // The one without the other.
      expect(await saying(tx, applied(about))).toBe(REFUSED);
      expect(await saying(tx, ends(about))).toBe(REFUSED);
      const other = id("usr");
      await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${other}, 1, ${OPENED}, ${OPENED})`;
      for (const [over, read] of [
        [{ resolution_message: "Autre chose." }, {}],
        [{ resolution_reason: "Autre chose." }, {}],
        [{ product: "never_received" }, {}],
        [{ product: null }, {}],
        [{ resolved_by: other }, { operator_id: other }],
        [{ decision: "supplied_as_agreed", given_back_xof: 0, product: null }, { still_held_by: "{}" }],
      ] as const) {
        expect([over, await saying(tx, all(ends(about, over, read), applied(about)))]).toEqual([over, REFUSED]);
        expect([over, await saying(tx, ends(about, over, read))]).toEqual([over, REFUSED]);
      }
      expect(await saying(tx, all(ends(about, {}, {}, "Autre chose."), applied(about)))).toBe(REFUSED);
      expect(await saying(tx, all(ends(about), applied(about, "2027-01-04T15:00:01Z")))).toBe(REFUSED);
      // Applied, it says so once and for all.
      expect(await saying(tx, all(ends(about), applied(about)), true)).toBe("none");
      expect(await saying(tx, applied(about, "2027-01-05T15:00:00Z"))).toBe(REFUSED);
      expect(await saying(tx, changes(about, { applied_at: null }))).toBe(REFUSED);
    }),
  );
  it(
    "never ends its case with the sums previewed while the payout was on its way",
    trial(async (tx) => {
      const about = await waiting(tx);
      const waits = { waits_for_payout: true };
      expect(await saying(tx, all(ends(about, {}, waits), applied(about)))).toBe(REFUSED);
      const plain = await reportedSale(tx);
      expect(await saying(tx, ends(plain, {}, waits))).toBe(REFUSED);
      expect(await saying(tx, ends(plain))).toBe("none");
    }),
  );
  it(
    "is a step of Studio's in its case, by its operator, in the words its buyer will read",
    trial(async (tx) => {
      const about = await waiting(tx);
      expect(await saying(tx, steps(about))).toBe("none");
      expect(await saying(tx, steps(about, { operator_id: null }))).toBe(CHECK);
      expect(await saying(tx, steps(about, { text: "Autre chose." }))).toBe(REFUSED);
      expect(await saying(tx, steps(about, { at: APPLIED }))).toBe(REFUSED);
      expect(await saying(tx, steps(await reportedSale(tx)))).toBe(REFUSED);
      expect(await saying(tx, all(ends(about), applied(about), steps(about)))).toBe(REFUSED);
    }),
  );
});
