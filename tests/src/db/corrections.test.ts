// A correction about a difference with the partner holds the shape db/migrations/0072_corrections.sql gives it, and
// 0085_off_statement.sql for money that no line says, whatever the server does (spec §16; F13; T34, T38, T40, T43; FQ127;
// docs/plans/stage-4-corrections.md section 3): two people for each, and at the commit it posted what it says, once, and
// settled its difference. Each test writes its own rows in a transaction that is rolled back.
import { createHash } from "node:crypto";
import { fakeClock, post, postOutside, recordDebit } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { OPENED, taken } from "../money/orders.ts";
import { newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";
import { AT } from "./pack-rows.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const REFUSED = "23000";
const UNIQUE = "23505";
const now = fakeClock(OPENED).peek();
const LATER = "2027-01-04T09:00:00Z";
type Row = Readonly<Record<string, unknown>>;
type Body = (sp: TransactionSql) => Promise<unknown>;

class Undo extends Error {}
/** What the commit of these alone would say: its refusal, or "none". */
async function atCommit(tx: TransactionSql, ...bodies: readonly Body[]): Promise<string> {
  const said = await sqlState(tx, async (sp) => {
    for (const body of bodies) await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    throw new Undo();
  });
  return said === `not a database error: ${String(new Undo())}` ? "none" : said;
}

let count = 0;
const reference = () => `K7M2-${"ABCDEFGHJKLMNPQRSTUVWXYZ"[(count += 1) % 24] ?? "A"}${"23456789"[count % 8] ?? "2"}QX`;
const PARTNER = { provider: "simulated", environment: "simulation" };
const BOOKS = { ...PARTNER, simulated: true };

async function person(tx: TransactionSql): Promise<string> {
  const who = id("usr");
  await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${who}, 1, ${AT}, ${AT})`;
  return who;
}
/** A PDF of `who`'s, attached to a difference: the partner's written answer. */
const answers =
  (differenceId: string, who: string): Body =>
  async (sp) => {
    const file = {
      ...{ id: id("upl"), uploader_id: who, purpose: "studio_proof", content_type: "application/pdf", byte_size: 9 },
      ...{ status: "ready", ready_byte_size: 9, url_expires_at: LATER, created_at: OPENED, ready_at: OPENED },
      updated_at: OPENED,
    };
    await sp`INSERT INTO app.upload ${sp(file)}`;
    const step = {
      difference_id: differenceId,
      kind: "proof_added",
      at: OPENED,
      by_operator: who,
      proofs: 1,
      note: "Écrit.",
    };
    const [event] = await sp<[{ seq: string }]>`INSERT INTO app.difference_event ${sp(step)} RETURNING seq::text`;
    const proof = {
      upload_id: file.id,
      difference_id: differenceId,
      position: 1,
      event_seq: event.seq,
      operator_id: who,
    };
    await sp`INSERT INTO app.difference_proof ${sp({ ...proof, attached_at: OPENED })}`;
  };

/** 300 the partner took on 4 January, which nothing here asked for, and what two people may do about it. */
async function taking(tx: TransactionSql, over: Row = {}) {
  await newBooks(tx);
  const difference = {
    ...{ ...BOOKS, id: id("dif"), reference: reference(), movement: "fee", direction: "out", kind: "partner_only" },
    ...{ provider_reference: `SIM-${id("FEE")}`, day: "2027-01-04", version: 1 },
    ...{ partner_xof: 300, partner_times: 1, partner_at: OPENED, opened_at: OPENED, updated_at: OPENED },
    ...over,
  };
  await tx`INSERT INTO app.difference ${tx(difference)}`;
  const [author, approver] = [await person(tx), await person(tx)];
  const correction = (its: Row = {}): Row => {
    const amount = its["amount_xof"] ?? 300;
    return {
      ...{ id: id("cor"), reference: reference(), difference_id: difference.id, kind: "loss", state: "proposed" },
      ...{ amount_xof: amount, effect: tx.json({ amount_xof: amount as number }), reason: "Personne ne l’explique." },
      ...{ by_operator: author, proposed_at: OPENED, updated_at: OPENED, version: 1 },
      ...its,
    };
  };
  const proposes =
    (its: Row): Body =>
    (sp) =>
      sp`INSERT INTO app.correction ${sp(its)}`;
  /** Its decision, `state`, by another person but for what a test changes. */
  const decides =
    (its: Row, state = "approved", by: Row = {}): Body =>
    (sp) => {
      const said = {
        state,
        decided_by: approver,
        decided_at: LATER,
        decision_note: "Vu.",
        stated: state === "approved" ? true : null,
        updated_at: LATER,
        version: 2,
      };
      return sp`UPDATE app.correction SET ${sp({ ...said, ...by })} WHERE id = ${its["id"] as string}`;
    };
  const settles =
    (by = "correction"): Body =>
    (sp) =>
      sp`UPDATE app.difference SET settled_at = ${LATER}, settled_by = ${by}, updated_at = ${LATER}, version = version + 1
         WHERE id = ${difference.id}`;
  /** What it says leaves our books too, because of `source`. */
  const posts =
    (source: Row, kind: "partner_fee" | "money_out_lost" = "money_out_lost", amount = 300): Body =>
    (sp) =>
      postOutside(
        sp,
        PARTNER,
        { kind, amount },
        { id: source["id"] as string, happenedAt: now.epochMicroseconds },
        now,
      );
  return { difference, author, approver, correction, proposes, decides, settles, posts };
}

describe("a correction of our accounts (FQ127; T40, T43)", () => {
  it("is proposed about a difference that isn't settled, says its sum, and is the only one that waits", () =>
    rolledBack(sql, async (tx) => {
      const { correction, proposes, settles } = await taking(tx);
      expect(await atCommit(tx, proposes(correction()))).toBe("none");
      const bad: Record<string, [Row, string]> = {
        "approved from the start": [{ state: "approved" }, REFUSED],
        "of another version": [{ version: 2 }, REFUSED],
        "about nothing": [{ difference_id: id("dif") }, REFUSED],
        "of a kind nobody knows": [{ kind: "shop_bears" }, CHECK],
        "of no sum": [{ amount_xof: 0 }, CHECK],
        "of our side, with a sum": [{ kind: "keep_ours" }, CHECK],
        "of another sum than its effect says": [{ effect: tx.json({ amount_xof: 299 }) }, CHECK],
        "with no sum in its effect": [{ effect: tx.json({}) }, CHECK],
        "with no reason": [{ reason: " " }, CHECK],
      };
      for (const [what, [over, code]] of Object.entries(bad))
        expect([what, await atCommit(tx, proposes(correction(over)))]).toEqual([what, code]);
      expect(await atCommit(tx, proposes(correction()), proposes(correction()))).toBe(UNIQUE);
      expect(await atCommit(tx, settles("partner"), proposes(correction()))).toBe(REFUSED);
    }));
  it("is approved by another person, who may refuse it as its author may, and then never moves again", () =>
    rolledBack(sql, async (tx) => {
      const { author, correction, proposes, decides, settles, posts } = await taking(tx);
      const its = correction();
      const approving = [posts(its), settles()];
      await proposes(its)(tx);
      expect(await atCommit(tx, decides(its), ...approving)).toBe("none");
      expect(await atCommit(tx, decides(its, "approved", { decided_by: author }), ...approving)).toBe(CHECK);
      expect(await atCommit(tx, decides(its, "refused", { decided_by: author }))).toBe("none");
      expect(await atCommit(tx, decides(its, "refused", { decision_note: null }))).toBe(CHECK);
      // Once approved, it says whether the partner's statements had all it's about; and only then.
      expect(await atCommit(tx, decides(its, "approved", { stated: null }), ...approving)).toBe(CHECK);
      expect(await atCommit(tx, decides(its, "refused", { stated: false }))).toBe(CHECK);
      const nobody = { decided_by: null, decided_at: null, decision_note: null };
      expect(await atCommit(tx, decides(its, "outdated", nobody))).toBe("none");
      expect(await atCommit(tx, decides(its, "outdated"))).toBe(CHECK);
      expect(await atCommit(tx, decides(its, "refused", { amount_xof: 200 }))).toBe(REFUSED);
      expect(await atCommit(tx, decides(its, "refused", { reason: "Autre chose." }))).toBe(REFUSED);
      await decides(its, "refused")(tx);
      for (const again of ["approved", "proposed", "refused"])
        expect(await atCommit(tx, decides(its, again, { version: 3 }))).toBe(REFUSED);
      expect(await atCommit(tx, (sp) => sp`DELETE FROM app.correction WHERE id = ${its["id"] as string}`)).toBe(
        REFUSED,
      );
      // Another may be proposed then.
      expect(await atCommit(tx, proposes(correction()))).toBe("none");
    }));
  it("once approved, posted what it says, once, and settled its difference; and nothing else does", () =>
    rolledBack(sql, async (tx) => {
      const { correction, proposes, decides, settles, posts } = await taking(tx);
      const its = correction();
      await proposes(its)(tx);
      expect(await atCommit(tx, decides(its), posts(its), settles())).toBe("none");
      expect(await atCommit(tx, decides(its), settles())).toBe(REFUSED);
      expect(await atCommit(tx, decides(its), posts(its))).toBe(REFUSED);
      expect(await atCommit(tx, decides(its), posts(its), settles("partner"))).toBe(REFUSED);
      expect(await atCommit(tx, decides(its), posts(its, "partner_fee"), settles())).toBe(REFUSED);
      expect(await atCommit(tx, decides(its), posts(its, "money_out_lost", 299), settles())).toBe(REFUSED);
      expect(await atCommit(tx, decides(its), posts(correction()), settles())).toBe(REFUSED);
      // Neither the entry nor the settlement goes without it.
      expect(await atCommit(tx, posts(its))).toBe(REFUSED);
      expect(await atCommit(tx, decides(its, "refused"), posts(its))).toBe(REFUSED);
      expect(await atCommit(tx, decides(its, "refused"), settles())).toBe(REFUSED);
      // And none waits about a difference that's settled.
      expect(await atCommit(tx, settles("partner"))).toBe(REFUSED);
    }));
  it("keeps our side on the partner's written answer alone", () =>
    rolledBack(sql, async (tx) => {
      const { difference, author, correction, proposes, decides, settles } = await taking(tx);
      const its = correction({ kind: "keep_ours", amount_xof: 0 });
      await proposes(its)(tx);
      expect(await atCommit(tx, decides(its), settles())).toBe(REFUSED);
      expect(await atCommit(tx, answers(difference.id, author), decides(its), settles())).toBe("none");
    }));
  it("makes nothing of money that no line says without that answer, a fee or a loss either (T34)", () =>
    rolledBack(sql, async (tx) => {
      const day = { ...BOOKS, id: id("pst"), day: "2027-01-04", opening_xof: -300, closing_xof: -300, lines: 0 };
      const [raw, received_at] = [Buffer.from("-300"), "2027-01-05T06:00:00Z"];
      const digest = createHash("sha256").update(raw).digest("hex");
      await newBooks(tx);
      await tx`INSERT INTO app.partner_statement ${tx({ ...day, raw, digest, received_at })}`;
      const { difference, author, correction, proposes, decides, settles, posts } = await taking(tx, {
        ...{ movement: "off_statement", provider_reference: day.day, statement_id: day.id },
        partner_at: `${day.day}T00:00:00Z`,
      });
      for (const [kind, entry] of [
        ["partner_fee", "partner_fee"],
        ["loss", "money_out_lost"],
      ] as const) {
        const its = correction({ kind });
        const done = [proposes(its), decides(its), posts(its, entry), settles()];
        expect([kind, await atCommit(tx, ...done)]).toEqual([kind, REFUSED]);
        expect([kind, await atCommit(tx, answers(difference.id, author), ...done)]).toEqual([kind, "none"]);
      }
    }));
  it("matches a payment to its order: that debit pays it, whole", () =>
    rolledBack(sql, async (tx) => {
      await newBooks(tx);
      const { debitId } = await recordDebit(tx, null, taken(now, 9_000), now);
      const { correction, proposes, decides, settles } = await taking(tx);
      const its = correction({ kind: "match_payment" });
      await proposes(its)(tx);
      const matched: Body = (sp) =>
        post(
          sp,
          debitId,
          { kind: "unexplained_matched", principal: 9_000, buyerFees: 0 },
          { id: its["id"] as string, happenedAt: now.epochMicroseconds },
          now,
        );
      // One that no payment is about, or that no order was paid by.
      expect(await atCommit(tx, decides(its), settles())).toBe(REFUSED);
      expect(await atCommit(tx, matched, decides(its), settles())).toBe(REFUSED);
      expect(await atCommit(tx, matched)).toBe(REFUSED);
    }));
});
