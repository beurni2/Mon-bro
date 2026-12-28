// A correction about a difference with the partner holds the shape db/migrations/0072_corrections.sql gives it, and
// 0087_off_statement.sql for money that no line says, whatever the server does (spec §16; F13; T34, T38, T40, T43; FQ127;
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
async function taking(tx: TransactionSql, over: Row = {}, books: Body = newBooks) {
  await books(tx);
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
    (source: Row, kind: "partner_fee" | "money_out_lost" | "own_money_in" = "money_out_lost", amount = 300): Body =>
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
      const { difference, author, correction, proposes, decides, settles, posts } = await taking(
        tx,
        await atNight(tx, -300),
      );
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

/** The start of 4 January, which its statement says the account began with `xof`: a difference about that, with no line. */
async function atNight(tx: TransactionSql, xof: number): Promise<Row> {
  const day = { ...BOOKS, id: id("pst"), day: "2027-01-04", opening_xof: xof, closing_xof: xof, lines: 0 };
  const [raw, received_at] = [Buffer.from(String(xof)), "2027-01-05T06:00:00Z"];
  const digest = createHash("sha256").update(raw).digest("hex");
  await newBooks(tx);
  await tx`INSERT INTO app.partner_statement ${tx({ ...day, raw, digest, received_at })}`;
  return {
    ...{ movement: "off_statement", provider_reference: day.day, statement_id: day.id },
    partner_at: `${day.day}T00:00:00Z`,
  };
}

/** 300 that came in on 4 January and that nothing of ours explains, or what `over` says instead. */
const coming = (tx: TransactionSql, over: Row = {}) => taking(tx, { movement: "other", direction: "in", ...over });
/** The same, beside what the test already has. */
const more = (tx: TransactionSql, over: Row = {}) =>
  taking(tx, { movement: "other", direction: "in", ...over }, () => Promise.resolve());

describe("what Mon Bro itself puts at the partner (FQ149; spec §16; T38, T40, T43)", () => {
  it("is all of some money that came in and that nothing of ours explains, on a proof, by an entry of its own", () =>
    rolledBack(sql, async (tx) => {
      const { difference, author, correction, proposes, decides, settles, posts } = await coming(tx);
      const its = correction({ kind: "own_money" });
      const all = [posts(its, "own_money_in"), settles()];
      await proposes(its)(tx);
      expect(await atCommit(tx, decides(its), ...all)).toBe(REFUSED);
      await answers(difference.id, author)(tx);
      expect(await atCommit(tx, decides(its), ...all)).toBe("none");
      // By a second person, like every other.
      expect(await atCommit(tx, decides(its, "approved", { decided_by: author }), ...all)).toBe(CHECK);
      expect(await atCommit(tx, decides(its), settles())).toBe(REFUSED);
      expect(await atCommit(tx, decides(its), posts(its, "own_money_in", 299), settles())).toBe(REFUSED);
      expect(await atCommit(tx, decides(its), posts(its, "partner_fee"), settles())).toBe(REFUSED);
      expect(await atCommit(tx, decides(its), ...all, posts(its, "own_money_in"))).toBe(UNIQUE);
      // Nor does its entry go without it, or by a correction that says something else.
      expect(await atCommit(tx, posts(its, "own_money_in"))).toBe(REFUSED);
      expect(await atCommit(tx, decides(its, "refused"), posts(its, "own_money_in"))).toBe(REFUSED);
    }));
  it("may have come with no line, between two days", () =>
    rolledBack(sql, async (tx) => {
      const { difference, author, correction, proposes, decides, settles, posts } = await coming(
        tx,
        await atNight(tx, 300),
      );
      const its = correction({ kind: "own_money" });
      const all = [proposes(its), decides(its), posts(its, "own_money_in"), settles()];
      expect(await atCommit(tx, ...all)).toBe(REFUSED);
      expect(await atCommit(tx, answers(difference.id, author), ...all)).toBe("none");
    }));
  it("nor by a correction that says something else", () =>
    rolledBack(sql, async (tx) => {
      const { correction, proposes, decides, settles, posts } = await taking(tx);
      const lost = correction();
      await proposes(lost)(tx);
      expect(await atCommit(tx, decides(lost), posts(lost), settles())).toBe("none");
      expect(await atCommit(tx, decides(lost), posts(lost), posts(lost, "own_money_in"), settles())).toBe(REFUSED);
    }));
  it.each([
    ["money that left", { direction: "out" }, {}],
    ["a part of it", {}, { amount_xof: 299 }],
    ["more than it", {}, { amount_xof: 301 }],
    ["one of two that came in alike", { partner_times: 2 }, {}],
    [
      "one that our books have too",
      { kind: "twice", partner_times: 2, ours_xof: 300, ours_at: OPENED, ours_recorded: true },
      { amount_xof: 600 },
    ],
    ["a movement of a kind we know", { movement: "payment" }, {}],
  ] as const)("not %s", (_, over: Row, says: Row) =>
    rolledBack(sql, async (tx) => {
      const { difference, author, correction, proposes, decides, settles, posts } = await coming(tx, over);
      const its = correction({ kind: "own_money", ...says });
      await answers(difference.id, author)(tx);
      await proposes(its)(tx);
      const amount = Number(its["amount_xof"]);
      expect(await atCommit(tx, decides(its), posts(its, "own_money_in", amount), settles())).toBe(REFUSED);
    }),
  );
  it("once for a movement, whatever comes later under the same reference, and as the commit leaves it", () =>
    rolledBack(sql, async (tx) => {
      const first = await coming(tx);
      const approving = async (its: Awaited<ReturnType<typeof coming>>, amount: number) => {
        const says = its.correction({ kind: "own_money", amount_xof: amount });
        await answers(its.difference.id, its.author)(tx);
        await its.proposes(says)(tx);
        return [its.decides(says), its.posts(says, "own_money_in", amount), its.settles()] as const;
      };
      const all = await approving(first, 300);
      // Its sum changes after the approval, in the same breath.
      const less: Body = (sp) =>
        sp`UPDATE app.difference SET partner_xof = 100, version = version + 1 WHERE id = ${first.difference.id}`;
      const [decides, posts, settles] = all;
      expect(await atCommit(tx, decides, posts, less, settles)).toBe(REFUSED);
      expect(await atCommit(tx, ...all)).toBe("none");
      for (const body of all) await body(tx);
      await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      await tx`SET CONSTRAINTS ALL DEFERRED`;
      const { provider_reference: named } = first.difference;
      const again = await approving(await more(tx, { provider_reference: named, partner_times: 2 }), 600);
      expect(await atCommit(tx, ...again)).toBe(REFUSED);
    }));
  it("so is another movement's, under another reference", () =>
    rolledBack(sql, async (tx) => {
      for (const its of [await coming(tx), await more(tx)]) {
        const says = its.correction({ kind: "own_money" });
        await answers(its.difference.id, its.author)(tx);
        await its.proposes(says)(tx);
        for (const body of [its.decides(says), its.posts(says, "own_money_in"), its.settles()]) await body(tx);
        await tx`SET CONSTRAINTS ALL IMMEDIATE`;
        await tx`SET CONSTRAINTS ALL DEFERRED`;
      }
    }));
  it("counts in the account the day it's approved, apart from what moved with a payment", () =>
    rolledBack(sql, async (tx) => {
      const { difference, author, correction, proposes, decides, settles, posts } = await coming(tx);
      const its = correction({ kind: "own_money" });
      await answers(difference.id, author)(tx);
      await proposes(its)(tx);
      for (const body of [decides(its), posts(its, "own_money_in"), settles()]) await body(tx);
      await tx`SET CONSTRAINTS ALL IMMEDIATE`;
      const moves = await tx<Row[]>`
        SELECT m.side, m.change_xof::float8 AS xof, m.day::text AS day FROM app.account_move m
        JOIN app.journal_entry j ON j.id = m.entry_id WHERE j.source_id = ${its["id"] as string}`;
      expect([...moves]).toEqual([{ side: "corrected", xof: 300, day: "2027-01-04" }]);
    }));
  it("moves Mon Bro's own funds and what the partner holds alone, and nothing else moves them", () =>
    rolledBack(sql, async (tx) => {
      const { difference, author, correction, proposes, decides, settles } = await coming(tx);
      const its = correction({ kind: "own_money" });
      await answers(difference.id, author)(tx);
      await proposes(its)(tx);
      /** An entry of the correction's, with the lines it's given: what no caller of ours can write. */
      const entry =
        (kind: string, lines: readonly (readonly [account: string, side: string, xof: number])[], of = its): Body =>
        async (sp) => {
          const made = id("jrn");
          await sp`
            INSERT INTO app.journal_entry ${sp({
              ...{ id: made, ...PARTNER, debit_id: null, kind, amount_xof: 300, currency: "XOF" },
              ...{ source_id: of["id"] as string, happened_at: OPENED, posted_at: OPENED },
            })}`;
          for (const [account, side, amount_xof] of lines)
            await sp`INSERT INTO app.journal_line ${sp({ entry_id: made, account, side, amount_xof })}`;
        };
      const [held, own] = [["partner_clearing", "debit", 300] as const, ["own_funds", "credit", 300] as const];
      const by = async (...bodies: readonly Body[]) => await atCommit(tx, decides(its), ...bodies, settles());
      expect(await by(entry("own_money_in", [held, own]))).toBe("none");
      const bad: Record<string, Body> = {
        "a buyer's": entry("own_money_in", [held, ["buyer_refund_payable", "credit", 300]]),
        "partly a shop's": entry("own_money_in", [
          held,
          ["own_funds", "credit", 200],
          ["merchant_eligible", "credit", 100],
        ]),
        "money that nothing explains": entry("money_out_unexplained", [
          ["unexplained_funds", "debit", 300],
          ["partner_clearing", "credit", 300],
        ]),
        "not at the partner": entry("own_money_in", [["losses_allocated", "debit", 300], own]),
      };
      for (const [what, body] of Object.entries(bad)) expect([what, await by(body)]).toEqual([what, REFUSED]);
      // Neither does a loss take from them.
      await decides(its, "refused")(tx);
      const lost = correction();
      await proposes(lost)(tx);
      const loses = (from: string) =>
        entry("money_out_lost", [[from, "debit", 300] as const, ["partner_clearing", "credit", 300]], lost);
      expect(await atCommit(tx, decides(lost), loses("losses_allocated"), settles())).toBe("none");
      expect(await atCommit(tx, decides(lost), loses("own_funds"), settles())).toBe(REFUSED);
    }));
});
