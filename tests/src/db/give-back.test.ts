// A difference whose money goes back to whoever paid it holds the shape db/migrations/0071_give_back.sql gives it, whatever
// the server does (spec §16, §17; F13; T34, T39, T40; docs/plans/stage-4-corrections.md section 2). Each test writes its own
// rows in a transaction that is rolled back.
import { fakeClock, post, recordDebit } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { OPENED, taken } from "../money/orders.ts";
import { newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const REFUSED = "23000";
const now = fakeClock(OPENED).peek();
type Row = Readonly<Record<string, unknown>>;
type Body = (sp: TransactionSql) => Promise<unknown>;

class Undo extends Error {}
/** What the commit of `body` alone would say: its refusal, or "none". */
async function atCommit(tx: TransactionSql, body: Body): Promise<string> {
  const said = await sqlState(tx, async (sp) => {
    await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    throw new Undo();
  });
  return said === `not a database error: ${String(new Undo())}` ? "none" : said;
}

let count = 0;
const reference = () => `K7M2-${"ABCDEFGHJKLMNPQRSTUVWXYZ"[(count += 1) % 24] ?? "A"}${"23456789"[count % 8] ?? "2"}QX`;
const BOOKS = { provider: "simulated", environment: "simulation", simulated: true };

/** A debit of 9 000 nobody asked for, its payment, and its difference. */
async function unasked(tx: TransactionSql) {
  await newBooks(tx);
  const its = taken(now, 9_000);
  const { debitId } = await recordDebit(tx, null, its, now);
  const payment = {
    ...{ ...BOOKS, id: id("pay"), reference: reference(), state: "to_verify", trouble: "not_asked" },
    ...{ trouble_since: OPENED, debit_id: debitId, provider_reference: its.providerReference },
    ...{ started_at: OPENED, updated_at: OPENED, version: 1 },
  };
  await tx`INSERT INTO app.payment ${tx(payment)}`;
  const difference = {
    ...{ ...BOOKS, id: id("dif"), reference: reference(), movement: "payment", direction: "in", kind: "partner_only" },
    ...{ provider_reference: its.providerReference, payment_id: payment.id, day: "2027-01-04", version: 1 },
    ...{ partner_xof: 9_000, partner_times: 1, partner_at: OPENED, opened_at: OPENED, updated_at: OPENED },
  };
  await tx`INSERT INTO app.difference ${tx(difference)}`;
  /** The journal owes it back, because of the difference `because` names; its payment is what that makes it. */
  const owes =
    (because = difference.id): Body =>
    async (sp) => {
      const source = { id: because, happenedAt: now.epochMicroseconds, because: "not_asked" } as const;
      await post(sp, debitId, { kind: "unexplained_owed_back" }, source, now);
      await sp`UPDATE app.payment SET state = 'confirmed', trouble = NULL, trouble_since = NULL, settled_at = ${OPENED},
                      version = 2 WHERE id = ${payment.id}`;
    };
  const settles =
    (over: Row = {}): Body =>
    (sp) => {
      const by = { settled_at: OPENED, settled_by: "given_back", version: 2, ...over };
      return sp`UPDATE app.difference SET ${sp(by)} WHERE id = ${difference.id}`;
    };
  return { payment, difference, owes, settles };
}
const both =
  (...bodies: readonly Body[]): Body =>
  async (sp) => {
    for (const body of bodies) await body(sp);
  };

describe("a difference given back (T34, T39, T40)", () => {
  it("is settled so once the journal owes that money back, because of it", () =>
    rolledBack(sql, async (tx) => {
      const { owes, settles } = await unasked(tx);
      expect(await atCommit(tx, both(owes(), settles()))).toBe("none");
      expect(await atCommit(tx, settles())).toBe(REFUSED);
      expect(await atCommit(tx, both(owes(id("dif")), settles()))).toBe(REFUSED);
      expect(await atCommit(tx, both(settles(), owes()))).toBe("none");
    }));
  it("is about money that came in once, in one payment, and that we recorded as nobody's", () =>
    rolledBack(sql, async (tx) => {
      const { owes, settles } = await unasked(tx);
      const ours = { kind: "amount", ours_xof: 15_000, ours_at: OPENED };
      const bad: Record<string, [Row, string]> = {
        "a payment of ours": [{ ...ours, ours_recorded: true }, CHECK],
        "twice in its statement": [{ partner_times: 2 }, CHECK],
        "another sum than its debit's": [{ partner_xof: 8_000 }, REFUSED],
        "in no payment of its own": [{ payment_id: null }, CHECK],
        "of a kind nobody knows": [{ settled_by: "corrected" }, CHECK],
      };
      for (const [what, [over, code]] of Object.entries(bad))
        expect([what, await atCommit(tx, both(owes(), settles(over)))]).toEqual([what, code]);
      // One of another sum than asked is nobody's too.
      expect(await atCommit(tx, both(owes(), settles({ ...ours, ours_recorded: false })))).toBe("none");
    }));
  it("has a step that says so, with its sum, who gave it back, and why", () =>
    rolledBack(sql, async (tx) => {
      const { difference } = await unasked(tx);
      const step = (over: Row) => {
        const its = { difference_id: difference.id, at: OPENED, kind: "given_back", amount_xof: 9_000, ...over };
        return sqlState(tx, (sp) => sp`INSERT INTO app.difference_event ${sp(its)}`);
      };
      const said = { by_operator: "usr_finance", note: "Personne ne le connaît." };
      expect(await step(said)).toBe("none");
      const bad: readonly Row[] = [
        { ...said, amount_xof: null },
        { ...said, amount_xof: 0 },
        { ...said, times: 1 },
        { ...said, note: null },
        { note: said.note },
        { kind: "settled" },
        { kind: "followed", ...said },
      ];
      for (const over of bad) expect([over, await step(over)]).toEqual([over, CHECK]);
    }));
});
