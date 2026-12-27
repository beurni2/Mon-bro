// A refund and its history hold the shape db/migrations/0061_refunds.sql and 0080_never_had.sql give them, whatever the API
// sends (spec §15, §17; T34, T38, T39, T41, T43, T55; F12, F13; docs/plans/stage-4-refunds.md sections 2 and 3). Each test
// writes its own rows, with random ids, in a transaction that is rolled back. What was owed before the slice is
// ./upgrade.test.ts's.
import { endOrder, fakeClock, post, setFinalPrice } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { OPENED, paidOrder } from "../money/orders.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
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
/** What a commit would say: its refusal, or "none". */
const atCommit = (tx: TransactionSql, body: Body) =>
  sqlState(tx, async (sp) => {
    await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
  });
class Undo extends Error {}
/** The same, undone after. */
async function undone(tx: TransactionSql, body: Body): Promise<string> {
  const said = await atCommit(tx, async (sp) => {
    await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    throw new Undo();
  });
  return said === `not a database error: ${String(new Undo())}` ? "none" : said;
}

let drawn = 0;
const reference = () => `R4M7-${"ABCDEFGHJKLMNPQRSTUVWXYZ"[(drawn += 1) % 24] ?? "A"}${"23456789"[drawn % 8] ?? "2"}QX`;

/** An order of 15 000 whose price ended at 10 000, and its refund of 5 000, as the server makes it. */
async function world(tx: TransactionSql) {
  await newBooks(tx);
  const { order, debit } = await paidOrder(tx, now);
  await setFinalPrice(tx, order, 10_000, now);
  await tx`SET CONSTRAINTS ALL IMMEDIATE`;
  await tx`SET CONSTRAINTS ALL DEFERRED`;
  const [row] = await tx<{ id: string }[]>`SELECT id FROM app.refund WHERE debit_id = ${debit}`;
  if (row === undefined) throw new Error("no refund");
  /** Moves it on, one version, a moment later: a doubt says since when, unless `over` does. */
  const change =
    (over: Row, of = row.id): Body =>
    (sp) => {
      const since = "trouble" in over ? { trouble_since: over["trouble"] === null ? null : LATER } : {};
      return sp`
        UPDATE app.refund SET ${sp({ updated_at: LATER, ...since, ...over })}, version = version + 1 WHERE id = ${of}`;
    };
  /** The partner gave it back: posted, and said. */
  const confirm: Body = async (sp) => {
    const source = { id: row.id, happenedAt: now.epochMicroseconds };
    await post(sp, debit, { kind: "refund_confirmed", amount: 5_000 }, source, now);
    await change({ state: "confirmed", confirmed_at: OPENED })(sp);
  };
  return { order, debit, refund: row.id, change, confirm };
}
const SENT = { state: "submitted", to_send: false, first_sent_at: LATER, sent_at: LATER };
/** The partner's record has nothing of it, since then. */
const NOT_HAD = { partner_status: "not_received", partner_heard_at: LAST, nothing_since: LATER };
const FAILED = { state: "exception", trouble: "refused" };
/** Another refund, as it's made: due. */
const made = (debit: string, over: Row = {}): Row => ({
  id: id("rfd"),
  reference: reference(),
  provider: "simulated",
  environment: "simulation",
  simulated: true,
  debit_id: debit,
  amount_xof: 5_000,
  currency: "XOF",
  reason: "price_difference",
  owed_since: OPENED,
  created_at: OPENED,
  state: "due",
  to_send: true,
  version: 1,
  updated_at: OPENED,
  ...over,
});
const insert =
  (row: Row): Body =>
  (sp) =>
    sp`INSERT INTO app.refund ${sp(row)}`;

const trial = (body: (tx: TransactionSql) => Promise<void>) => () => rolledBack(sql, body);

describe("a refund", () => {
  it(
    "is made due, of a debit, for a sum and a reason of ours, in a partner's money that says if it's made up (T43, T44)",
    trial(async (tx) => {
      const { debit } = await world(tx);
      const bad: Record<string, [Row, string]> = {
        "of nothing": [{ amount_xof: 0 }, CHECK],
        "of less than nothing": [{ amount_xof: -5_000 }, CHECK],
        "in another currency": [{ currency: "EUR" }, CHECK],
        "for a reason of nobody's": [{ reason: "goodwill" }, CHECK],
        "of a debit nobody made": [{ debit_id: id("deb") }, FOREIGN],
        "at another partner than its debit's": [{ provider: "another" }, FOREIGN],
        "real money said to be made up": [{ environment: "live" }, CHECK],
        "a simulated partner's real money": [{ environment: "live", simulated: false }, FOREIGN],
        "sent already": [{ ...SENT }, REFUSED],
        "confirmed already": [{ ...SENT, state: "confirmed", confirmed_at: LATER }, REFUSED],
        "at another version": [{ version: 2 }, REFUSED],
        "that nothing will send": [{ to_send: false }, CHECK],
        "made before it was owed": [{ owed_since: LATER }, CHECK],
        "of a reference that isn't one": [{ reference: "remboursement" }, CHECK],
      };
      for (const [name, [over, code]] of Object.entries(bad))
        expect([name, await sqlState(tx, insert(made(debit, over)))]).toEqual([name, code]);
      const [{ reference: own }] = await tx<[{ reference: string }]>`
        SELECT reference FROM app.refund WHERE debit_id = ${debit}`;
      expect(await sqlState(tx, insert(made(debit, { reference: own })))).toBe(UNIQUE);
    }),
  );
  it(
    "says of itself what its state allows, and nothing else (T34)",
    trial(async (tx) => {
      const { change } = await world(tx);
      const first = async (then: Row, code: string) => {
        const said = await undone(tx, change(then));
        expect([then, said]).toEqual([then, code]);
      };
      await first(SENT, "none");
      await first({ ...SENT, to_send: true }, "none");
      for (const bad of [
        { trouble: "refused" },
        { sent_at: LATER },
        { first_sent_at: LATER },
        { ask_since: LATER },
        { asked_at: LATER },
        { ...SENT, sent_at: OPENED, first_sent_at: LATER },
        { ...SENT, state: "due" },
        { ...SENT, trouble: "mismatch" },
        { ...SENT, confirmed_at: LATER },
        { ...SENT, partner_status: "pending" },
        { ...SENT, partner_status: "done", partner_heard_at: LATER },
        { ...SENT, provider_reference: "a\nb" },
        { assignee_id: id("usr") },
        { next_check_at: LATER },
      ])
        await first(bad, CHECK);
      await first({ updated_at: "2027-01-04T07:00:00Z" }, REFUSED);
      await first({ state: "confirmed", confirmed_at: LATER, to_send: false }, REFUSED);
      expect(await atCommit(tx, change(SENT))).toBe("none");
      const [second, third] = [LATER, LAST];
      for (const [then, code] of [
        [{ ...FAILED, updated_at: third }, "none"],
        [{ state: "exception", updated_at: third }, CHECK],
        [{ ...FAILED, to_send: true }, CHECK],
        [{ ...FAILED, trouble: "late" }, CHECK],
        [{ ...FAILED, trouble_since: null }, CHECK],
        [{ trouble_since: LATER }, CHECK],
        [{ state: "confirmed", updated_at: second }, CHECK],
        [{ state: "resolved_unpaid", updated_at: second }, REFUSED],
        [{ state: "due", updated_at: second }, REFUSED],
      ] as const)
        await first(then, code);
    }),
  );
  it(
    "says since when the partner's record has nothing of it only while that's so, whichever server writes it (F13, T59)",
    trial(async (tx) => {
      const { change, refund } = await world(tx);
      /** Whether it does once each of these is written. */
      const says = async (...writes: readonly Row[]) => {
        let kept: boolean | undefined;
        const said = await undone(tx, async (sp) => {
          for (const then of writes) await change(then)(sp);
          [{ kept }] = await sp<[{ kept: boolean }]>`
            SELECT nothing_since IS NOT NULL AS kept FROM app.refund WHERE id = ${refund}`;
        });
        return said === "none" ? kept : said;
      };
      const notHad = { ...SENT, ...NOT_HAD };
      expect(await says(notHad)).toBe(true);
      expect(await says({ ...notHad, partner_status: "failed" })).toBe(true);
      for (const still of [{ asked_at: LAST }, { partner_status: "failed" }, { ...FAILED, trouble_since: LAST }])
        expect([still, await says(notHad, { updated_at: LAST, ...still })]).toEqual([still, true]);
      // What a server that doesn't know of it writes: it leaves again, or the partner says something else.
      for (const ends of [{ sent_at: LAST }, { partner_status: "pending" }, { partner_status: "unknown" }])
        expect([ends, await says(notHad, { updated_at: LAST, ...ends })]).toEqual([ends, false]);
      for (const never of [
        { ...SENT, nothing_since: LATER },
        { ...notHad, nothing_since: OPENED },
        { nothing_since: LATER },
      ])
        expect([never, await says(never)]).toEqual([never, false]);
    }),
  );
  it(
    "keeps what it gives back, and moves one version at a time",
    trial(async (tx) => {
      const { change, refund, debit } = await world(tx);
      for (const kept of [
        { amount_xof: 4_000 },
        { reason: "not_supplied" },
        { reference: reference() },
        { debit_id: id("deb") },
        { owed_since: "2027-01-04T07:59:00Z" },
        { created_at: "2027-01-04T08:00:01Z", updated_at: LATER },
        { replaces: id("rfd") },
        { environment: "sandbox" },
        { id: id("rfd") },
      ])
        expect([kept, await sqlState(tx, change(kept))]).toEqual([kept, REFUSED]);
      const skips = (sp: TransactionSql) => sp`UPDATE app.refund SET version = version + 2 WHERE id = ${refund}`;
      const stays = (sp: TransactionSql) => sp`UPDATE app.refund SET to_send = to_send WHERE id = ${refund}`;
      for (const wrong of [skips, stays]) expect(await sqlState(tx, wrong)).toBe(REFUSED);
      expect(await atCommit(tx, change(SENT))).toBe("none");
      // When it was first sent stays, and it's never sent before it was.
      expect(await sqlState(tx, change({ first_sent_at: LAST, sent_at: LAST, updated_at: LAST }))).toBe(REFUSED);
      expect(await sqlState(tx, change({ first_sent_at: null, sent_at: null, updated_at: LAST }))).toBe(REFUSED);
      expect(await atCommit(tx, change({ sent_at: LAST, updated_at: LAST }))).toBe("none");
      expect(await sqlState(tx, change({ sent_at: LATER, updated_at: LAST }))).toBe(REFUSED);
      expect(await sqlState(tx, change({ updated_at: LATER }))).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.refund WHERE debit_id = ${debit}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.refund CASCADE`)).toBe(REFUSED);
    }),
  );
  it(
    "is confirmed with the journal, for the same sum at the same moment, or not at all (T34, T38)",
    trial(async (tx) => {
      const { change, confirm, debit, refund } = await world(tx);
      expect(await atCommit(tx, change(SENT))).toBe("none");
      const says = { state: "confirmed", confirmed_at: OPENED };
      expect(await atCommit(tx, change(says))).toBe(REFUSED);
      const posts =
        (amount: number, happenedAt = now.epochMicroseconds, source = refund): Body =>
        (sp) =>
          post(sp, debit, { kind: "refund_confirmed", amount }, { id: source, happenedAt }, now);
      const both =
        (...posted: Parameters<typeof posts>): Body =>
        async (sp) => {
          await posts(...posted)(sp);
          await change(says)(sp);
        };
      expect(await undone(tx, both(5_000))).toBe("none");
      expect(await atCommit(tx, both(4_000))).toBe(REFUSED);
      expect(await atCommit(tx, both(5_000, now.epochMicroseconds - 1n))).toBe(REFUSED);
      expect(await atCommit(tx, both(5_000, now.epochMicroseconds, id("rfd")))).toBe(REFUSED);
      expect(await atCommit(tx, confirm)).toBe("none");
      // For good: what the partner says after changes neither its state, nor when, nor which movement paid it.
      for (const wrong of [
        { state: "cancelled", confirmed_at: null },
        { state: "submitted", confirmed_at: null },
        { confirmed_at: LATER },
        { provider_reference: "SIM-REF-OTHER" },
      ])
        expect(await sqlState(tx, change({ ...wrong, updated_at: LAST }))).toBe(REFUSED);
      expect(await sqlState(tx, change({ trouble: "refused", updated_at: LAST }))).toBe(CHECK);
      expect(await atCommit(tx, change({ trouble: "mismatch", ask_since: LAST, updated_at: LAST }))).toBe("none");
    }),
  );
  it(
    "is all that's owed: no more, no less, and none that the journal doesn't owe (T39)",
    trial(async (tx) => {
      const { debit, change } = await world(tx);
      expect(await atCommit(tx, insert(made(debit)))).toBe(REFUSED);
      expect(await atCommit(tx, insert(made(debit, { amount_xof: 1 })))).toBe(REFUSED);
      expect(await atCommit(tx, change({ state: "cancelled", to_send: false }))).toBe(REFUSED);
      // Of an order still open, nothing is owed.
      const other = await paidOrder(tx, now);
      expect(await atCommit(tx, insert(made(other.debit)))).toBe(REFUSED);
      // The whole payment goes back once the order ends, by one refund.
      expect(await atCommit(tx, (sp) => endOrder(sp, other.order, "buyer_cancelled", now))).toBe("none");
      const rows =
        await tx`SELECT amount_xof::int AS amount, reason, state FROM app.refund WHERE debit_id = ${other.debit}`;
      expect([...rows]).toEqual([{ amount: 15_000, reason: "buyer_cancelled", state: "due" }]);
      // Nor does the journal owe a sum that no refund gives back.
      const owes = async (sp: TransactionSql) => {
        const entry = { id: id("jre"), kind: "share_owed_back", source_id: id("src"), debit_id: debit };
        await sp`INSERT INTO app.journal_entry ${sp({
          ...{ ...entry, provider: "simulated", environment: "simulation", amount_xof: 1_000, currency: "XOF" },
          ...{ happened_at: OPENED, posted_at: OPENED },
        })}`;
        await sp`INSERT INTO app.journal_line ${sp([
          { entry_id: entry.id, account: "conditional_merchant_payable", side: "debit", amount_xof: 1_000 },
          { entry_id: entry.id, account: "buyer_refund_payable", side: "credit", amount_xof: 1_000 },
        ])}`;
      };
      expect(await atCommit(tx, owes)).toBe(REFUSED);
      const both: Body = async (sp) => {
        await owes(sp);
        await insert(made(debit, { amount_xof: 1_000 }))(sp);
      };
      expect(await atCommit(tx, both)).toBe("none");
    }),
  );
  it(
    "is replaced once, by the same sum for the same reason, owed since the same moment, once refused (T41; F12)",
    trial(async (tx) => {
      const { debit, refund, change } = await world(tx);
      const again = (over: Row = {}) => made(debit, { created_at: LAST, updated_at: LAST, replaces: refund, ...over });
      const closes = change({ state: "resolved_unpaid", trouble: null, updated_at: LAST });
      expect(await sqlState(tx, insert(again()))).toBe(REFUSED);
      expect(await atCommit(tx, change(SENT))).toBe("none");
      expect(await sqlState(tx, insert(again()))).toBe(REFUSED);
      expect(await sqlState(tx, closes)).toBe(REFUSED);
      for (const trouble of ["mismatch", "unknown_status"])
        expect(
          await sqlState(tx, async (sp) => {
            await change({ state: "exception", trouble })(sp);
            await closes(sp);
          }),
        ).toBe(REFUSED);
      expect(await atCommit(tx, change(FAILED))).toBe("none");
      // Never closed alone, nor with another beside it while it's still open.
      expect(await atCommit(tx, closes)).toBe(REFUSED);
      expect(await sqlState(tx, insert(again()))).toBe(REFUSED);
      const replace =
        (over: Row = {}): Body =>
        async (sp) => {
          await closes(sp);
          await insert(again(over))(sp);
        };
      for (const wrong of [{ amount_xof: 4_999 }, { reason: "not_supplied" }, { owed_since: LATER }])
        expect(await sqlState(tx, replace(wrong))).toBe(REFUSED);
      expect(await atCommit(tx, replace({ replaces: null }))).toBe(REFUSED);
      expect(await atCommit(tx, replace())).toBe("none");
      expect(await sqlState(tx, insert(again()))).toBe(UNIQUE);
      expect(await sqlState(tx, change({ state: "submitted", updated_at: LAST }))).toBe(REFUSED);
    }),
  );
  it(
    "isn't made up where the simulated partner has no tables (T44)",
    trial(async (tx) => {
      const { debit } = await world(tx);
      await dropBooks(tx);
      expect(await sqlState(tx, insert(made(debit)))).toBe(REFUSED);
    }),
  );
});

describe("a refund's history", () => {
  it(
    "says who for what an operator did, the partner's word with what brought it, and is never rewritten",
    trial(async (tx) => {
      const { refund } = await world(tx);
      const step = (row: Row) =>
        sqlState(tx, (sp) => sp`INSERT INTO app.refund_event ${sp({ refund_id: refund, at: LATER, ...row })}`);
      const who = id("usr");
      for (const good of [
        { kind: "sent" },
        { kind: "no_answer" },
        { kind: "confirmed", effective_at: LATER, amount_xof: 5_000 },
        { kind: "asked", by_operator: who, note: "Une question." },
        { kind: "followed", by_operator: who },
        { kind: "relaunched", by_operator: who, note: "Refusé." },
      ])
        expect([good, await step(good)]).toEqual([good, "none"]);
      for (const bad of [
        { kind: "paid" },
        { kind: "reversed" },
        { kind: "asked" },
        { kind: "sent", by_operator: who },
        { kind: "sent", note: "Sans auteur." },
        { kind: "followed", by_operator: who, note: "" },
        { kind: "followed", by_operator: who, note: " début" },
        { kind: "followed", by_operator: who, note: "x".repeat(1_001) },
        { kind: "confirmed", said: "confirmed" },
        { kind: "heard", said: "confirmed" },
        { kind: "answered", said: "confirmed" },
        { kind: "confirmed", amount_xof: 0 },
      ])
        expect([bad, await step(bad)]).toEqual([bad, CHECK]);
      expect(await step({ kind: "heard", said: "confirmed", message_id: id("pmg") })).toBe(FOREIGN);
      expect(await sqlState(tx, (sp) => sp`UPDATE app.refund_event SET note = NULL WHERE refund_id = ${refund}`)).toBe(
        REFUSED,
      );
      expect(await sqlState(tx, (sp) => sp`DELETE FROM app.refund_event WHERE refund_id = ${refund}`)).toBe(REFUSED);
      expect(await sqlState(tx, (sp) => sp`TRUNCATE app.refund_event`)).toBe(REFUSED);
    }),
  );
});
