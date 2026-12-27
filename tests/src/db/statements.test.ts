// The partner's statements, the days of its account on our side, and the differences hold the shape
// db/migrations/0070_statements.sql gives them, whatever the server does (spec §16, §19; F13; T14, T34, T38, T40, T42, T44,
// T56; docs/plans/stage-4-reconciliation.md sections 2, 4 and 5). Each test writes its own rows, with random ids and a
// partner of its own, in a transaction that is rolled back.
import { createHash } from "node:crypto";
import { fakeClock, lockOrder, openOrder, recordDebit } from "@monbro/api/testing";
import type { TransactionSql } from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { appSql, rolledBack, sqlState } from "../database.ts";
import { OPENED, taken, terms } from "../money/orders.ts";
import { dropBooks, newBooks } from "../money/simulated-books.ts";
import { randomId as id } from "../random.ts";
import { AT } from "./pack-rows.ts";

const sql = appSql(3);
afterAll(() => sql.end({ timeout: 5 }));

const CHECK = "23514";
const UNIQUE = "23505";
const FOREIGN = "23503";
const REFUSED = "23000";
const now = fakeClock(OPENED).peek();
const DAY = "2027-01-04";
const NEXT = "2027-01-05";
const LATER = "2027-01-06T09:00:00Z";
const LAST = "2027-01-06T10:00:00Z";

type Row = Readonly<Record<string, unknown>>;
type Body = (sp: TransactionSql) => Promise<unknown>;
class Undo extends Error {}
/** What a commit would say: its refusal, or "none". What it did is kept only when `kept`. */
async function saying(tx: TransactionSql, body: Body, kept = false): Promise<string> {
  const said = await sqlState(tx, async (sp) => {
    await body(sp);
    await sp`SET CONSTRAINTS ALL IMMEDIATE`;
    await sp`SET CONSTRAINTS ALL DEFERRED`;
    if (!kept) throw new Undo();
  });
  return said === `not a database error: ${String(new Undo())}` ? "none" : said;
}
const all =
  (...bodies: readonly Body[]): Body =>
  async (sp) => {
    for (const body of bodies) await body(sp);
  };
const insert =
  (table: string, ...rows: readonly Row[]): Body =>
  (sp) =>
    sp`INSERT INTO ${sp(`app.${table}`)} ${sp(rows as Row[])}`;

let count = 0;
const reference = () => `D4M7-${"ABCDEFGHJKLMNPQRSTUVWXYZ"[(count += 1) % 24] ?? "A"}${"23456789"[count % 8] ?? "2"}QX`;
const theirs = () => `SIM-PAY-${id("").slice(1, 13).toUpperCase()}`;

/** A partner of the test's own, so nothing another test left is in its books. */
interface Partner {
  readonly provider: string;
  readonly environment: string;
  readonly simulated: boolean;
}
const partner = (): Partner => ({
  provider: `p_${createHash("sha256").update(id("p")).digest("hex").slice(0, 16)}`,
  environment: "simulation",
  simulated: true,
});
const where = ({ provider, environment }: Partner) => ({ provider, environment });

const RAW = Buffer.from("the day, as it came");
/** A statement of `day`: from nothing to nothing, with no line. */
const statement = (of: Partner, over: Row = {}): Row => ({
  ...of,
  id: id("pst"),
  day: DAY,
  opening_xof: 0,
  closing_xof: 0,
  lines: 0,
  raw: RAW,
  digest: createHash("sha256").update(RAW).digest("hex"),
  received_at: "2027-01-05T00:36:00Z",
  ...over,
});
const line = (of: Row, over: Row = {}): Row => ({
  statement_id: of["id"],
  position: 1,
  kind: "collection",
  provider_reference: theirs(),
  reference: null,
  merchant: null,
  direction: "in",
  amount_xof: 15_000,
  currency: "XOF",
  effective_at: "2027-01-04T08:01:00Z",
  ...over,
});
/** A statement of one payment of 15 000. */
function oneLine(of: Partner, over: Row = {}, itsLine: Row = {}): { row: Row; line: Row; writes: Body } {
  const row = statement(of, { lines: 1, closing_xof: 15_000, ...over });
  const its = line(row, itsLine);
  return { row, line: its, writes: all(insert("partner_statement", row), insert("statement_line", its)) };
}

/** What the partner said, as a message, and the line of a statement it was read from. */
const message = (of: Partner, from: Row, over: Row = {}): Row => ({
  ...where(of),
  ...{ id: id("pms"), event_id: `statement ${id("e")}`, raw: RAW, received_at: LATER },
  ...{ statement_id: from["id"], statement_position: 1 },
  ...over,
});
/** A PDF of an operator's, ready to be attached. */
const upload = (uploader: string, over: Row = {}): Row & { readonly id: string } => ({
  ...{ id: id("upl"), merchant_id: null, uploader_id: uploader, purpose: "studio_proof" },
  ...{ content_type: "application/pdf", byte_size: 9, status: "ready", ready_byte_size: 9 },
  ...{ url_expires_at: LATER, created_at: OPENED, ready_at: OPENED, updated_at: OPENED },
  ...over,
});

const trial = (body: (tx: TransactionSql, of: Partner) => Promise<void>) => () =>
  rolledBack(sql, async (tx) => {
    await newBooks(tx);
    await body(tx, partner());
  });

describe("a statement (T34, T40, T44)", () => {
  it(
    "is one day of one account, once, received after its end, with its own bytes' digest",
    trial(async (tx, of) => {
      const bad: Record<string, [Row, string]> = {
        "before its day is over": [{ received_at: "2027-01-04T23:59:59Z" }, CHECK],
        "with another digest": [{ digest: createHash("sha256").update("other").digest("hex") }, CHECK],
        "compared before it came": [{ compared_at: "2027-01-05T00:35:59Z", same_lines: 0 }, CHECK],
        "compared, without saying how many lines are the same": [{ compared_at: LATER }, CHECK],
        "with more lines the same than it has": [{ compared_at: LATER, same_lines: 1 }, CHECK],
        "live, and simulated": [{ environment: "live" }, CHECK],
        "of the simulated partner, for real": [{ provider: "simulated", environment: "live", simulated: false }, CHECK],
      };
      for (const [what, [over, code]] of Object.entries(bad))
        expect([what, await saying(tx, insert("partner_statement", statement(of, over)))]).toEqual([what, code]);
      expect(await saying(tx, insert("partner_statement", statement(of)), true)).toBe("none");
      expect(await saying(tx, insert("partner_statement", statement(of)))).toBe(UNIQUE);
      expect(await saying(tx, insert("partner_statement", statement(of, { environment: "sandbox" })))).toBe("none");
      const next = statement(of, { day: NEXT, received_at: LATER });
      expect(await saying(tx, insert("partner_statement", next))).toBe("none");
    }),
  );
  it(
    "is simulated only beside the simulated partner",
    trial(async (tx, of) => {
      await dropBooks(tx);
      expect(await saying(tx, insert("partner_statement", statement(of)))).not.toBe("none");
      const live = statement(of, { environment: "live", simulated: false });
      expect(await saying(tx, insert("partner_statement", live))).toBe("none");
    }),
  );
  it(
    "has all its lines, in order, of its day, and they make its closing balance",
    trial(async (tx, of) => {
      const { row, writes } = oneLine(of);
      expect(await saying(tx, writes)).toBe("none");
      const two = { ...row, lines: 2, opening_xof: -4_000, closing_xof: 10_700 };
      const second = line(row, { position: 2, kind: "fee", direction: "out", amount_xof: 300 });
      expect(await saying(tx, all(insert("partner_statement", two), insert("statement_line", line(row), second)))).toBe(
        "none",
      );
      const bad: Record<string, Body> = {
        "without its line": insert("partner_statement", row),
        "of another closing balance": oneLine(of, { closing_xof: 14_999 }).writes,
        "of another opening balance": oneLine(of, { opening_xof: 1 }).writes,
        "with a line too many": all(writes, insert("statement_line", second)),
        "with a hole in its order": oneLine(of, {}, { position: 2 }).writes,
        "with a line of the day before": oneLine(of, {}, { effective_at: "2027-01-03T23:59:59Z" }).writes,
        "with a line of the day after": oneLine(of, {}, { effective_at: "2027-01-05T00:00:00Z" }).writes,
      };
      for (const [what, body] of Object.entries(bad)) expect([what, await saying(tx, body)]).toEqual([what, REFUSED]);
    }),
  );
  it(
    "says of each line what moved, which way, and how much",
    trial(async (tx, of) => {
      const row = statement(of, { lines: 1, closing_xof: 15_000 });
      const says = (over: Row) =>
        saying(tx, all(insert("partner_statement", row), insert("statement_line", line(row, over))));
      for (const kind of ["collection", "repayment", "withdrawal"])
        expect([kind, await says({ kind })]).toEqual([kind, "none"]);
      for (const kind of ["refund", "payout", "fee", "reversal"])
        expect([kind, await says({ kind })]).toEqual([kind, CHECK]);
      expect(await says({ kind: "collection", direction: "out" })).toBe(CHECK);
      expect(await says({ kind: "gift" })).toBe(CHECK);
      expect(await says({ amount_xof: 0 })).toBe(CHECK);
      expect(await says({ currency: "EUR" })).toBe(CHECK);
      expect(await says({ provider_reference: "two words" })).toBe(CHECK);
    }),
  );
  it(
    "never changes, but once, when it's compared",
    trial(async (tx, of) => {
      const { row, writes } = oneLine(of);
      expect(await saying(tx, writes, true)).toBe("none");
      const update =
        (over: Row): Body =>
        (sp) =>
          sp`UPDATE app.partner_statement SET ${sp(over)} WHERE id = ${row["id"] as string}`;
      const compared = { compared_at: LATER, same_lines: 1 };
      expect(await saying(tx, update({ opening_xof: 1 }))).toBe(REFUSED);
      expect(await saying(tx, update({ ...compared, closing_xof: 14_000 }))).toBe(REFUSED);
      expect(await saying(tx, update({ ...compared, same_lines: 2 }))).toBe(CHECK);
      expect(await saying(tx, update(compared), true)).toBe("none");
      expect(await saying(tx, update({ compared_at: LAST }))).toBe(REFUSED);
      expect(await saying(tx, update({ compared_at: null, same_lines: null }))).toBe(REFUSED);
      for (const refused of [
        (sp: TransactionSql) => sp`DELETE FROM app.partner_statement WHERE id = ${row["id"] as string}`,
        (sp: TransactionSql) =>
          sp`UPDATE app.statement_line SET amount_xof = 1 WHERE statement_id = ${row["id"] as string}`,
        (sp: TransactionSql) => sp`DELETE FROM app.statement_line WHERE statement_id = ${row["id"] as string}`,
      ])
        expect(await saying(tx, refused)).toBe(REFUSED);
    }),
  );
});

describe("a day of the account on our side (T40, T42)", () => {
  /** What the partner took for an order, in our journal: 15 000 on the 4th. */
  async function paid(tx: TransactionSql, of: Partner): Promise<string> {
    const order = await openOrder(tx, await terms(tx), now);
    const its = taken(now, 15_000, { ...of, providerReference: theirs() });
    const { debitId } = await recordDebit(tx, await lockOrder(tx, order), its, now);
    const [entry] = await tx<[{ id: string }]>`SELECT id FROM app.journal_entry WHERE debit_id = ${debitId}`;
    return entry.id;
  }
  const day = (of: Partner, over: Row = {}): Row => ({
    ...where(of),
    ...{ day: DAY, opening_xof: 0, in_xof: 15_000, out_xof: 0, corrections_xof: 0, closing_xof: 15_000 },
    closed_at: LATER,
    ...over,
  });
  const counts = (of: Partner, entry: string, on = DAY): Row => ({ ...where(of), entry_id: entry, day: on });
  it(
    "closes with the entries counted on it, and no other",
    trial(async (tx, of) => {
      const entry = await paid(tx, of);
      const closes = (over: Row = {}) => insert("account_day", day(of, over));
      const counted = insert("account_day_entry", counts(of, entry));
      expect(await saying(tx, all(closes(), counted))).toBe("none");
      const bad: Record<string, [Body, string]> = {
        "without its entry": [closes(), REFUSED],
        "of another sum": [all(closes({ in_xof: 14_000, closing_xof: 14_000 }), counted), REFUSED],
        "with what came in as a correction": [all(closes({ in_xof: 0, corrections_xof: 15_000 }), counted), REFUSED],
        "that doesn't add up": [all(closes({ closing_xof: 15_001 }), counted), CHECK],
        "from a balance nobody closed": [all(closes({ opening_xof: 5, closing_xof: 15_005 }), counted), REFUSED],
        "before it's over": [all(closes({ closed_at: "2027-01-04T23:59:59Z" }), counted), CHECK],
        "before the entry's own day": [
          all(closes({ day: "2027-01-03" }), insert("account_day_entry", counts(of, entry, "2027-01-03"))),
          REFUSED,
        ],
        "with another partner's entry": [
          all(closes(), insert("account_day_entry", counts(of, await paid(tx, partner())))),
          REFUSED,
        ],
        "that isn't there": [counted, FOREIGN],
      };
      for (const [what, [body, code]] of Object.entries(bad))
        expect([what, await saying(tx, body)]).toEqual([what, code]);
      // On a later day than its own, when its own had closed.
      const none = { in_xof: 0, closing_xof: 0 };
      const late = all(closes(none), closes({ day: NEXT }), insert("account_day_entry", counts(of, entry, NEXT)));
      expect(await saying(tx, late)).toBe("none");
    }),
  );
  it(
    "follows the day before it, never leaves one out, and is never opened again",
    trial(async (tx, of) => {
      const entry = await paid(tx, of);
      const nothing = { opening_xof: 15_000, in_xof: 0 };
      const first = all(insert("account_day", day(of)), insert("account_day_entry", counts(of, entry)));
      expect(await saying(tx, first, true)).toBe("none");
      expect(await saying(tx, insert("account_day", day(of, { ...nothing, day: NEXT })))).toBe("none");
      expect(
        await saying(
          tx,
          insert("account_day", day(of, { ...nothing, day: "2027-01-06", closed_at: "2027-01-07T01:00:00Z" })),
        ),
      ).toBe(REFUSED);
      expect(await saying(tx, insert("account_day", day(of, { day: NEXT, in_xof: 0, closing_xof: 0 })))).toBe(REFUSED);
      expect(await saying(tx, insert("account_day", day(of)))).toBe(UNIQUE);
      const another = await paid(tx, of);
      expect(await saying(tx, insert("account_day_entry", counts(of, another)))).toBe(REFUSED);
      expect(await saying(tx, insert("account_day_entry", counts(of, entry)))).toBe(UNIQUE);
      for (const refused of [
        (sp: TransactionSql) => sp`UPDATE app.account_day SET closed_at = ${LAST} WHERE provider = ${of.provider}`,
        (sp: TransactionSql) => sp`DELETE FROM app.account_day WHERE provider = ${of.provider}`,
        (sp: TransactionSql) => sp`UPDATE app.account_day_entry SET day = ${NEXT} WHERE entry_id = ${entry}`,
        (sp: TransactionSql) => sp`DELETE FROM app.account_day_entry WHERE entry_id = ${entry}`,
      ])
        expect(await saying(tx, refused)).toBe(REFUSED);
    }),
  );
});

describe("a difference (F13; T34, T38)", () => {
  /** A payment of 15 000 the statement doesn't have. */
  const difference = (of: Partner, over: Row = {}): Row => ({
    ...of,
    ...{ id: id("dif"), reference: reference(), movement: "payment", provider_reference: theirs(), direction: "in" },
    ...{ kind: "ours_only", day: DAY, ours_xof: 15_000, ours_at: OPENED, ours_recorded: true },
    ...{ opened_at: LATER, updated_at: LATER, version: 1 },
    ...over,
  });
  const THEIRS = { partner_xof: 15_000, partner_times: 1, partner_at: OPENED };
  const NOT_OURS = { ours_xof: null, ours_at: null, ours_recorded: null };
  const PAYOUT = { movement: "payout", direction: "out" };
  it(
    "says which side has what",
    trial(async (tx, of) => {
      const says = (over: Row) => saying(tx, insert("difference", difference(of, over)));
      const good: Record<string, Row> = {
        "ours alone": {},
        "the partner's alone": { kind: "partner_only", ...NOT_OURS, ...THEIRS },
        twice: { kind: "twice", ...THEIRS, partner_times: 2 },
        "another sum": { kind: "amount", ...THEIRS, partner_xof: 14_500 },
        "another sum than one only asked for": { kind: "amount", ...THEIRS, partner_xof: 14_500, ours_recorded: false },
        "a payout that waits, in parts that add up": { ...PAYOUT, kind: "amount", ...THEIRS, ours_recorded: false },
      };
      for (const [what, over] of Object.entries(good)) expect([what, await says(over)]).toEqual([what, "none"]);
      const bad: Record<string, Row> = {
        "ours alone, never recorded": { ours_recorded: false },
        "ours alone, that the partner has": THEIRS,
        "the partner's alone, that we have": { kind: "partner_only", ...THEIRS },
        "nobody's": { kind: "partner_only", ...NOT_OURS },
        "twice, once": { kind: "twice", ...THEIRS },
        "twice, of another sum": { kind: "twice", ...THEIRS, partner_times: 2, partner_xof: 14_500 },
        "another sum, the same": { kind: "amount", ...THEIRS },
        "another sum, the same as one only asked for": { kind: "amount", ...THEIRS, ours_recorded: false },
        "another sum, the same as a payout's that left": { ...PAYOUT, kind: "amount", ...THEIRS },
        "a sum with no time": { ours_at: null },
        "a refund that comes in": { movement: "refund" },
        "a fee about a payout": { movement: "fee", direction: "out", payout_id: id("pyo") },
        "looked at again by nobody": { next_check_at: LAST },
        "settled by nobody": { settled_at: LATER },
        "settled by itself": { settled_at: LATER, settled_by: "nobody" },
        "settled before it was found": { settled_at: OPENED, settled_by: "partner" },
        "of a kind we don't know": { kind: "lost" },
      };
      for (const [what, over] of Object.entries(bad)) expect([what, await says(over)]).toEqual([what, CHECK]);
      expect(await says({ statement_id: id("pst") })).toBe(FOREIGN);
      expect(await says({ payment_id: id("pay") })).toBe(FOREIGN);
    }),
  );
  it(
    "says of money that moved with no line which day began so, by that day's statement, and nothing of ours (T40)",
    trial(async (tx, of) => {
      const { row: its, writes } = oneLine(of);
      expect(await saying(tx, writes, true)).toBe("none");
      const at = { day: DAY, provider_reference: DAY, statement_id: its["id"], direction: "out" };
      const off = (over: Row = {}) =>
        difference(of, {
          ...{ movement: "off_statement", kind: "partner_only", ...NOT_OURS },
          ...{ partner_xof: 500, partner_times: 1, partner_at: `${DAY}T00:00:00Z`, ...at, ...over },
        });
      const says = (over: Row) => saying(tx, insert("difference", off(over)));
      for (const direction of ["in", "out"])
        expect([direction, await says({ direction })]).toEqual([direction, "none"]);
      const bad: Record<string, Row> = {
        "before its statement": { statement_id: null },
        "by the partner's reference": { provider_reference: theirs() },
        "by another day": { provider_reference: NEXT },
        "by no day": { provider_reference: "2027-1-4" },
        "during its day": { partner_at: `${DAY}T00:00:01Z` },
        "several times": { kind: "twice", partner_times: 2, ours_xof: 500, ours_at: OPENED, ours_recorded: true },
        "which we have too": { kind: "amount", ours_xof: 400, ours_at: OPENED, ours_recorded: true },
        "about a payment": { payment_id: id("pay") },
        "about a debt": { debt_id: id("dbt") },
      };
      for (const [what, over] of Object.entries(bad)) expect([what, await says(over)]).toEqual([what, CHECK]);
      // Nor by another day's statement, then or since.
      const next = statement(of, { day: NEXT, received_at: LATER });
      expect(await saying(tx, insert("partner_statement", next), true)).toBe("none");
      expect(await says({ statement_id: next["id"] })).toBe(REFUSED);
      const row = off();
      expect(await saying(tx, insert("difference", row), true)).toBe("none");
      const shownBy = (statementId: unknown): Body => {
        const its = { statement_id: statementId as string, updated_at: LAST, version: 2 };
        return (sp) => sp`UPDATE app.difference SET ${sp(its)} WHERE id = ${row["id"] as string}`;
      };
      expect(await saying(tx, shownBy(next["id"]))).toBe(REFUSED);
      expect(await saying(tx, shownBy(row["statement_id"]))).toBe("none");
    }),
  );
  it(
    "is the one open about its movement, and may come back once settled",
    trial(async (tx, of) => {
      const row = difference(of);
      expect(await saying(tx, insert("difference", row), true)).toBe("none");
      const same = { provider_reference: row["provider_reference"] };
      expect(await saying(tx, insert("difference", difference(of, same)))).toBe(UNIQUE);
      expect(await saying(tx, insert("difference", difference(of, { ...same, movement: "other" })))).toBe("none");
      expect(await saying(tx, insert("difference", difference(partner(), same)))).toBe("none");
      const settles: Body = (sp) => sp`
        UPDATE app.difference SET settled_at = ${LAST}, settled_by = 'partner', updated_at = ${LAST}, version = 2
        WHERE id = ${row["id"] as string}`;
      expect(await saying(tx, all(settles, insert("difference", difference(of, same))))).toBe("none");
    }),
  );
  it(
    "stays about its movement, one version at a time, and once settled only gains proofs",
    trial(async (tx, of) => {
      const { row: day, writes } = oneLine(of);
      const row = difference(of, { statement_id: day["id"] });
      expect(await saying(tx, all(writes, insert("difference", row)), true)).toBe("none");
      const change = (over: Row, version = 2): Body => {
        const its = { updated_at: LAST, version, ...over };
        return (sp) => sp`UPDATE app.difference SET ${sp(its)} WHERE id = ${row["id"] as string}`;
      };
      expect(await saying(tx, change({ assignee_id: null }))).toBe("none");
      expect(await saying(tx, change({}, 3))).toBe(REFUSED);
      expect(await saying(tx, change({}, 1))).toBe(REFUSED);
      expect(await saying(tx, change({ updated_at: OPENED }))).toBe(REFUSED);
      expect(await saying(tx, change({ statement_id: null }))).toBe(REFUSED);
      expect(await saying(tx, change({ provider_reference: theirs() }))).toBe(REFUSED);
      expect(await saying(tx, change({ reference: reference() }))).toBe(REFUSED);
      expect(await saying(tx, change({ kind: "amount", ...THEIRS, partner_xof: 1 }))).toBe("none");
      expect(await saying(tx, change({ settled_at: LAST, settled_by: "partner" }), true)).toBe("none");
      expect(await saying(tx, change({}, 3))).toBe("none");
      expect(await saying(tx, change({ settled_at: null, settled_by: null }, 3))).toBe(REFUSED);
      expect(await saying(tx, change({ ours_xof: 1 }, 3))).toBe(REFUSED);
      const gone: Body = (sp) => sp`DELETE FROM app.difference WHERE id = ${row["id"] as string}`;
      expect(await saying(tx, gone)).toBe(REFUSED);
      // The statements that show it are each written once.
      const shows = insert("statement_difference", { statement_id: day["id"], difference_id: row["id"] });
      expect(await saying(tx, shows, true)).toBe("none");
      expect(await saying(tx, shows)).toBe(UNIQUE);
      const hidden: Body = (sp) =>
        sp`DELETE FROM app.statement_difference WHERE difference_id = ${row["id"] as string}`;
      expect(await saying(tx, hidden)).toBe(REFUSED);
    }),
  );
  it(
    "has a history that never changes, each step with its own words",
    trial(async (tx, of) => {
      const row = difference(of);
      expect(await saying(tx, insert("difference", row), true)).toBe("none");
      const step = (over: Row) => insert("difference_event", { difference_id: row["id"], at: LATER, ...over });
      const good: readonly Row[] = [
        { kind: "found" },
        { kind: "asked" },
        { kind: "asked", by_operator: "usr_finance", note: "Vérifier." },
        { kind: "answered", times: 0 },
        { kind: "answered", times: 2, amount_xof: 15_000 },
        { kind: "no_answer" },
        { kind: "followed", by_operator: "usr_finance", note: null },
        { kind: "proof_added", by_operator: "usr_finance", proofs: 1, note: "Le relevé." },
        { kind: "settled" },
      ];
      for (const over of good) expect([over, await saying(tx, step(over))]).toEqual([over, "none"]);
      const bad: readonly Row[] = [
        { kind: "answered" },
        { kind: "answered", times: 1 },
        { kind: "answered", times: 0, amount_xof: 15_000 },
        { kind: "found", times: 1, amount_xof: 15_000 },
        { kind: "found", by_operator: "usr_finance" },
        { kind: "asked", note: "Vérifier." },
        { kind: "followed" },
        { kind: "proof_added", by_operator: "usr_finance", note: "Le relevé." },
        { kind: "proof_added", by_operator: "usr_finance", proofs: 6, note: "Le relevé." },
        { kind: "settled", by_operator: "usr_finance" },
        { kind: "followed", by_operator: "usr_finance", note: " " },
        { kind: "corrected" },
      ];
      for (const over of bad) expect([over, await saying(tx, step(over))]).toEqual([over, CHECK]);
      expect(await saying(tx, step({ kind: "found" }), true)).toBe("none");
      for (const refused of [
        (sp: TransactionSql) =>
          sp`UPDATE app.difference_event SET at = ${LAST} WHERE difference_id = ${row["id"] as string}`,
        (sp: TransactionSql) => sp`DELETE FROM app.difference_event WHERE difference_id = ${row["id"] as string}`,
      ])
        expect(await saying(tx, refused)).toBe(REFUSED);
    }),
  );
  it(
    "keeps its proofs: an operator's own ready file, once, with their note (T14)",
    trial(async (tx, of) => {
      const row = difference(of);
      expect(await saying(tx, insert("difference", row), true)).toBe("none");
      const [admin, other] = [id("usr"), id("usr")];
      for (const who of [admin, other])
        await tx`INSERT INTO app.app_user (id, version, created_at, updated_at) VALUES (${who}, 1, ${AT}, ${AT})`;
      const noted = async (who: string, over: Row = {}) => {
        const its = { kind: "proof_added", at: LATER, by_operator: who, proofs: 1, note: "Le relevé.", ...over };
        const step = { difference_id: row["id"], ...its } as Record<string, string | number | null>;
        const [event] = await tx<[{ seq: string }]>`INSERT INTO app.difference_event ${tx(step)} RETURNING seq::text`;
        return event.seq;
      };
      const ready = async (uploader = admin, over: Row = {}): Promise<string> => {
        const its = upload(uploader, over);
        expect(await saying(tx, insert("upload", its), true)).toBe("none");
        return its.id;
      };
      const seq = await noted(admin);
      const proof = (uploadId: string, over: Row = {}): Body =>
        insert("difference_proof", {
          ...{ upload_id: uploadId, difference_id: row["id"], position: 1, event_seq: seq, operator_id: admin },
          attached_at: LATER,
          ...over,
        });
      const file = await ready();
      expect(await saying(tx, proof(file))).toBe("none");
      expect(await saying(tx, proof(await ready(other)))).toBe(REFUSED);
      expect(await saying(tx, proof(file, { operator_id: other }))).toBe(REFUSED);
      expect(await saying(tx, proof(file, { event_seq: await noted(admin, { kind: "followed", proofs: null }) }))).toBe(
        REFUSED,
      );
      expect(
        await saying(
          tx,
          proof(await ready(admin, { purpose: "case_evidence", content_type: "image/jpeg", width: 1200, height: 900 })),
        ),
      ).toBe(REFUSED);
      expect(await saying(tx, proof(file), true)).toBe("none");
      expect(await saying(tx, proof(file, { position: 2 }))).toBe(UNIQUE);
      expect(await saying(tx, proof(await ready()))).toBe(UNIQUE);
      const [used] = await tx<[{ it: boolean }]>`SELECT app.upload_in_use(${file}) AS it`;
      expect(used.it).toBe(true);
      const gone: Body = (sp) => sp`DELETE FROM app.difference_proof WHERE upload_id = ${file}`;
      expect(await saying(tx, gone)).toBe(REFUSED);
    }),
  );
});

describe("what a statement told first (T34)", () => {
  it(
    "is kept beside the partner's messages, once, with the line it came from",
    trial(async (tx, of) => {
      const { row, writes } = oneLine(of);
      expect(await saying(tx, writes, true)).toBe("none");
      const kept = (over: Row = {}): Body => insert("partner_message", message(of, row, over));
      expect(await saying(tx, kept(where(partner())))).toBe(FOREIGN);
      expect(await saying(tx, kept(), true)).toBe("none");
      expect(await saying(tx, kept())).toBe(UNIQUE);
      expect(await saying(tx, kept({ statement_position: 2 }))).toBe(FOREIGN);
      expect(await saying(tx, kept({ statement_position: null }))).toBe(CHECK);
      expect(await saying(tx, kept({ statement_id: null, statement_position: null }))).toBe("none");
      // It's handled once, and stays the line's.
      const change =
        (over: Row): Body =>
        (sp) =>
          sp`UPDATE app.partner_message SET ${sp(over)} WHERE statement_id = ${row["id"] as string}`;
      expect(await saying(tx, change({ statement_id: null, statement_position: null }))).toBe(REFUSED);
      expect(await saying(tx, change({ handled_at: LATER, outcome: "applied" }))).toBe("none");
    }),
  );
});
