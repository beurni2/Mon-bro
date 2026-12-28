// The differences between the partner's books and ours (the contract's StudioDifference; spec §16, §19; S12; F13; T24, T34,
// T40, T42, T55; ADR-077; docs/plans/stage-4-reconciliation.md section 4). `examine…` says, for a payment, a refund, a
// payout, a shop's debt or a movement nothing here is about, what each side has for each of its movements, and what
// differs: from the database alone, as it is under the locks its own words take. Then it opens what's new, brings up to
// date what's open, and settles what no longer differs. It posts nothing, and doing it twice changes nothing.
// `examineAccount` does so for what the account changed by with no line (docs/plans/stage-4-off-statement.md).
//
// - Ours is what we recorded on the partner's word, or only what we asked for while that isn't settled.
// - Theirs is what a statement has; of a movement no statement has yet, what the partner last told us of it. That it says
//   what we have doesn't stand for the statement of the day our own movement was on: it has it, or the two differ.
// - What a statement shows, the partner's own answer doesn't settle: it then contradicts itself. A later statement does,
//   or our side taking what it says.
//
// Whoever calls one holds the locks its subject's own words take, and read the clock after them (T1, T24).

import type postgres from "postgres";
import { outbox } from "../command.ts";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import type { ServerNow } from "../time/clock.ts";
import { dayOf, fromMicros, later, pgInstant } from "../time/instants.ts";
import { outdate } from "./correction-records.ts";
import type { InstructionTable } from "./instructions.ts";
import { heldOfEach } from "./journal.ts";
import { changesOf, firstDay } from "./partner-account.ts";
import { MOST_SENT, NEVER_HAD_MS, RECORD_LAG_MS, type Word } from "./partner-talk.ts";
import type { Movement, StatementLine } from "./partner.ts";
import { shopNamed, type Columns, type Partner, type Payment } from "./payments.ts";
import { us, type Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;
type Way = "in" | "out";

/** The contract's MovementKind. */
export type DifferenceMovement =
  "payment" | "refund" | "payout" | "taken_back" | "shop_return" | "fee" | "other" | "off_statement";
export type DifferenceKind = "ours_only" | "partner_only" | "twice" | "amount";

/** What the partner calls a movement, in the contract's words. */
export const MOVEMENT_OF: Readonly<Record<StatementLine["kind"], DifferenceMovement>> = {
  collection: "payment",
  reversal: "taken_back",
  refund: "refund",
  payout: "payout",
  repayment: "shop_return",
  fee: "fee",
  withdrawal: "other",
};
/** And the other way round: none for money that moved with no line. */
export const KIND_OF: Readonly<Record<Exclude<DifferenceMovement, "off_statement">, StatementLine["kind"]>> = {
  payment: "collection",
  taken_back: "reversal",
  refund: "refund",
  payout: "payout",
  shop_return: "repayment",
  fee: "fee",
  other: "withdrawal",
};

/** A movement as we have it. */
interface Ours {
  /** The partner's reference for it, once it gave one. */
  readonly reference: string | null;
  readonly amountXof: number;
  readonly at: bigint;
  /** Whether the partner said that it moved, and our accounts hold it; else it's only what we asked for. */
  readonly recorded: boolean;
  /** Whether it said otherwise of it since, in a message. */
  readonly denied?: boolean;
  /** What else left there and two people wrote off, a fee or a loss (FQ127): our books hold it as gone too. */
  readonly offXof?: number;
}
/** A movement as the partner has it. */
interface Told {
  /** The partner's own; the day, for what the account changed by with no line. */
  readonly reference: string;
  readonly direction: Way;
  /** Its sum, each time. */
  readonly amountXof: number;
  readonly times: number;
  /** The sum of each line of its statements that has it, less than nothing for one the other way; none in its word alone. */
  readonly parts: readonly number[];
  readonly at: bigint;
  /** The last statement that has it. */
  readonly statementId: string | null;
  /** Whether that statement names another shop than ours: it's then another movement than ours, under its reference. */
  readonly elsewhere: boolean;
  /** Of one a statement has: whether the partner's last word of it is that it didn't leave, came back, or was another sum. */
  readonly denied?: boolean;
}

/** What a difference is about: what's here of its movement, and nothing for one that nothing here is about. */
interface About {
  readonly movement: DifferenceMovement;
  readonly direction: Way;
  readonly payment_id?: string;
  readonly refund_id?: string;
  readonly payout_id?: string;
  readonly debt_id?: string;
}
/** What differs, of one movement. */
export interface Gap {
  readonly about: About;
  readonly kind: DifferenceKind;
  readonly ours: Ours | null;
  readonly told: Told | null;
  readonly statementId: string | null;
  /**
   * Whether what left there may be written off: statements have all of it, and the partner's last word doesn't deny it, since
   * what a message or its record says alone may be taken back. Of a refund or a payout, they have our own movement too,
   * whole, since another may be that very money, or the rest of it.
   */
  readonly stated: boolean;
}
/** What differs of a payment, a refund, a payout or a debt, and the partner's references for each movement it has. */
interface Looked {
  readonly gaps: readonly Gap[];
  readonly names: readonly string[];
}
/** The same of a refund or a payout, with all that the partner has of it. */
interface LookedInstruction extends Looked {
  readonly theirs: readonly Told[];
  /** Whether two people corrected something of it. */
  readonly corrected: boolean;
  /** Our own movement, once it's confirmed: the partner's reference for it, and all that our books say left by it. */
  readonly own: { readonly reference: string | null; readonly amountXof: number } | null;
  /** Whether it still waits for its money to leave. */
  readonly waits: boolean;
}

/** An open difference `f` whose movement was nothing here. */
export const ofNothing = (tx: Tx) =>
  tx`(f.payment_id IS NULL AND f.refund_id IS NULL AND f.payout_id IS NULL AND f.debt_id IS NULL)`;

/**
 * What a difference `f` says that the partner holds more than we count, or less, below 0: more came in, or less went out.
 * Only what we recorded is counted: a sum only asked for isn't there.
 */
export const heldMore = (tx: Tx) => tx`(CASE f.direction WHEN 'in' THEN 1 ELSE -1 END
  * (coalesce(f.partner_xof * f.partner_times, 0) - CASE WHEN f.ours_recorded THEN f.ours_xof ELSE 0 END))`;
/** Whether one that isn't settled says that the partner may hold less of its payment's money than we count. */
export const partnerHoldsLess = (tx: Tx) => tx`(f.settled_at IS NULL AND ${heldMore(tx)} < 0)`;
/**
 * Whether one says so of the payment `p` whose debit `d` goes back, read under its order's lock: nothing more leaves it
 * meanwhile (T39, T41). Of a debit that didn't pay its order `o`, one about the payment it repeats, or another repeat,
 * counts as much: the partner may have a single debit where we count two, under the other's reference.
 */
export const lacksFor = (tx: Tx) => tx`
  (${partnerHoldsLess(tx)} AND (f.payment_id = p.id OR (o.paid_by IS DISTINCT FROM d.id AND f.payment_id IN (
    SELECT x.id FROM app.payment x WHERE x.id = coalesce(p.repeats, p.id) OR x.repeats = coalesce(p.repeats, p.id)))))`;
export async function mayLack(tx: Tx, debitId: string): Promise<boolean> {
  const [row] = await tx<{ may: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM app.difference f WHERE ${lacksFor(tx)}) AS may
    FROM app.debit d JOIN app.payment p ON p.debit_id = d.id LEFT JOIN app.paid_order o ON o.id = d.order_id
    WHERE d.id = ${debitId}
  `;
  return row?.may === true;
}

/** The day the instruction `row` first left, on the partner's clock at the earliest: an hour apart from ours. */
export const firstLeft = (tx: Tx, table: InstructionTable, row: Sql) => tx`(
  SELECT ((min(e.at) - interval '1 hour') AT TIME ZONE 'UTC')::date FROM app.${tx(`${table}_event`)} e
  WHERE e.${tx(`${table}_id`)} = ${row}.id AND e.kind = 'sent')`;
/**
 * Whether the open difference `f` may be about the instruction `row` (a table's alias), that the partner's record doesn't
 * have (F13; spec §16): it says so, or its movement is of the same kind and nothing here is about it. Not one of a day
 * before `row` first left, nor one that the partner said is for another shop than `merchant`, an expression (null: none
 * was named). So may what a later day began with more or less, with no line, whatever its sum: it's all that moved since
 * the day before, `row`'s money and others' together.
 */
export const mayBeOf = (tx: Tx, table: InstructionTable, row: Sql, merchant: Sql) => tx`(
  f.settled_at IS NULL AND f.provider = ${row}.provider AND f.environment = ${row}.environment
  AND (f.${tx(`${table}_id`)} = ${row}.id OR (
    f.movement = 'off_statement' AND f.day > ${firstLeft(tx, table, row)}
  ) OR (
    f.movement = ${table} AND ${ofNothing(tx)} AND f.day >= ${firstLeft(tx, table, row)}
    AND NOT EXISTS (
      SELECT 1 FROM app.partner_message m
      WHERE m.provider = f.provider AND m.environment = f.environment AND m.said ->> 'kind' = ${table}
        AND m.said ->> 'providerReference' = f.provider_reference AND m.said ->> 'merchant' <> ${merchant}))))`;
const mayBeStated = (tx: Tx, table: InstructionTable, row: Sql, merchant: Sql) =>
  tx`EXISTS (SELECT 1 FROM app.difference f WHERE ${mayBeOf(tx, table, row, merchant)})`;
/**
 * Whether the instruction `row` left as often as one does by itself (T41): where the partner's record never shows what it
 * does, each time more would move the money again.
 */
export const leftTwice = (tx: Tx, table: InstructionTable, row: Sql) => tx`(
  (SELECT count(*) FROM app.${tx(`${table}_event`)} e
   WHERE e.${tx(`${table}_id`)} = ${row}.id AND e.kind = 'sent') >= ${MOST_SENT})`;
/** Whether one that the partner's record never had may leave once more by itself (T41): not while its statements may have it. */
export const mayLeaveAgain = (tx: Tx, table: InstructionTable, row: Sql, merchant: Sql) =>
  tx`(NOT ${leftTwice(tx, table, row)} AND NOT ${mayBeStated(tx, table, row, merchant)})`;
/**
 * Whether the partner's record says of `row`, sent, that it never had it, and has nothing more to say of it: heard since it
 * last left, and nothing told us of it before (`lostTrace`).
 */
export const stillNotHad = (tx: Tx, row: Sql) => tx`(
  ${row}.state = 'submitted' AND ${row}.ask_since IS NULL AND ${row}.provider_reference IS NULL
  AND ${row}.partner_status IS NOT DISTINCT FROM 'not_received' AND ${row}.partner_heard_at > ${row}.sent_at)`;
/**
 * Whether the partner told us of `row`, which didn't move the money that we know of, and says since that it has no trace
 * of it: it leaves no more, and is closed as one that it never had, or stays so (./instruction-word.ts `toldOtherwise`).
 * Not one it said was done, its statement too: its money moved, or may have.
 */
export const lostTrace = (tx: Tx, table: InstructionTable, row: Sql) => tx`(
  -- One it had refused: a refund is still open, a payout is over.
  ${row}.state IN ('exception', 'refused') AND ${row}.trouble IS NOT DISTINCT FROM 'mismatch'
  AND ${row}.partner_status IS NOT DISTINCT FROM 'not_received'
  AND NOT EXISTS (SELECT 1 FROM app.${tx(`${table}_event`)} e
                  WHERE e.${tx(`${table}_id`)} = ${row}.id AND e.said IN ('confirmed', 'reversed')))`;
/**
 * Whether the partner's record has had nothing of `row` since some moment (0082), once it had the time to catch up with what
 * is in doubt: it neither leaves again nor is closed while a difference may be about it (`mayBeOf`), and waits for nothing
 * else but time.
 */
export const waitsForDifferences = (tx: Tx, row: Sql) => tx`(${row}.nothing_since IS NOT NULL AND coalesce(
  ${row}.partner_heard_at >= ${row}.ask_since + ${RECORD_LAG_MS} * interval '1 millisecond', ${row}.ask_since IS NULL))`;
/** The contract's NextSending: whether one that the partner has nothing of leaves once more by itself (T41). */
export type NextSending = "again" | "kept" | "none";
/** What says it, of one sent: whether it leaves no more, whatever may hold it, and what may be it all the same. */
export interface NotHad {
  readonly over: boolean;
  /** The open differences that may be about it, the oldest first. */
  readonly stated: readonly { readonly id: string; readonly reference: string; readonly since_us: string }[];
}
/** The same of a refund or a payout that the partner says it has nothing of, still to be closed; undefined of any other. */
export async function notHad(
  tx: Tx,
  table: InstructionTable,
  id: string,
  merchant: string | null,
): Promise<NotHad | undefined> {
  const [row] = await tx<NotHad[]>`
    SELECT ${lostTrace(tx, table, tx`i`)} OR ${leftTwice(tx, table, tx`i`)} AS over,
           (SELECT coalesce(json_agg(json_build_object('id', f.id, 'reference', f.reference, 'since_us', ${us(tx, tx`f.opened_at`)})
                                     ORDER BY f.opened_at, f.id COLLATE "C"), '[]'::json)
            FROM app.difference f WHERE ${mayBeOf(tx, table, tx`i`, tx`${merchant}::text`)}) AS stated
    FROM app.${tx(table)} i
    WHERE i.id = ${id} AND (${stillNotHad(tx, tx`i`)} OR ${lostTrace(tx, table, tx`i`)})
  `;
  return row;
}
/**
 * Whether one that the partner's record has had nothing of `since` then, as it says again to what was asked at `askedAt`,
 * never reached it (T41, F13). It has said so for two days without a break, since it last left and since anything else was
 * heard of it: what it told us of until then may have moved the money. And its statements say so too: each was compared,
 * from the day it first left, on the partner's clock at the earliest, to the day after those two days began, and none may
 * have it.
 */
export async function neverHad(
  tx: Tx,
  table: InstructionTable,
  held: { readonly partner: Partner; readonly its: { readonly id: string }; readonly merchant: string | null },
  since: bigint | null,
  askedAt: bigint,
): Promise<boolean> {
  if (since === null || askedAt < later(since, NEVER_HAD_MS)) return false;
  const { partner, its, merchant } = held;
  const [row] = await tx<{ never: boolean }[]>`
    SELECT NOT EXISTS (
      SELECT 1 FROM generate_series(
        greatest(${firstLeft(tx, table, tx`i`)}, ${firstDay(tx, partner)}),
        (${pgInstant(since)}::timestamptz AT TIME ZONE 'UTC')::date + 1, interval '1 day') d (day)
      WHERE NOT EXISTS (
        SELECT 1 FROM app.partner_statement s WHERE s.provider = i.provider AND s.environment = i.environment
          AND s.day = d.day::date AND s.compared_at IS NOT NULL)
    ) AND NOT ${mayBeStated(tx, table, tx`i`, tx`${merchant}::text`)} AS never
    FROM app.${tx(table)} i WHERE i.id = ${its.id}
  `;
  return row?.never === true;
}

// ---- What the partner has.

/** The most times a movement is said to be there (`partner_times`); past that, it's said once, with all that moved. */
const MOST_TIMES = 100;
/**
 * What its statements have of the movements it names `names`, or that give our reference back: one for each movement. A
 * line may name the shop it's for: when each of its lines names another than `merchant`, ours, it's another movement
 * (spec §16).
 */
async function inStatements(
  tx: Tx,
  { provider, environment }: Partner,
  kind: StatementLine["kind"],
  names: readonly string[],
  reference: string | null,
  merchant: string | null,
): Promise<Told[]> {
  const rows = await tx<
    {
      reference: string;
      direction: Way;
      each_xof: number;
      times: number;
      parts: number[];
      at_us: string;
      statement_id: string;
      elsewhere: boolean;
    }[]
  >`
    SELECT m.reference, CASE WHEN m.moved > 0 THEN 'in' ELSE 'out' END AS direction,
           -- Several under one reference: as many times when each is the same sum, else all that moved, what came less
           -- what went. One that came and went back whole moved nothing.
           CASE WHEN m.alike THEN m.each ELSE abs(m.moved) END::float8 AS each_xof,
           CASE WHEN m.alike THEN m.lines ELSE 1 END::int4 AS times,
           array(SELECT part * sign(m.moved) FROM unnest(m.parts) part)::float8[] AS parts,
           ${us(tx, tx`m.at`)} AS at_us, m.statement_id, m.elsewhere
    FROM (
      SELECT l.provider_reference AS reference, min(l.amount_xof) AS each, count(*) AS lines, min(l.effective_at) AS at,
             sum(CASE l.direction WHEN 'in' THEN l.amount_xof ELSE -l.amount_xof END) AS moved,
             array_agg(CASE l.direction WHEN 'in' THEN l.amount_xof ELSE -l.amount_xof END) AS parts,
             min(l.amount_xof) = max(l.amount_xof) AND min(l.direction) = max(l.direction)
               AND count(*) <= ${MOST_TIMES} AS alike,
             (array_agg(s.id ORDER BY s.day DESC))[1] AS statement_id,
             bool_and(coalesce(l.merchant <> ${merchant}::text, false)) AS elsewhere
      FROM app.statement_line l JOIN app.partner_statement s ON s.id = l.statement_id
      WHERE s.provider = ${provider} AND s.environment = ${environment} AND l.kind = ${kind}
        AND (l.provider_reference = ANY (${[...names]}) OR l.reference = ${reference}::text)
      GROUP BY l.provider_reference) m
    WHERE m.moved <> 0 ORDER BY m.at, m.reference COLLATE "C"
  `;
  return rows.map((row) => ({
    reference: row.reference,
    direction: row.direction,
    amountXof: row.each_xof,
    times: row.times,
    parts: row.parts,
    at: fromMicros(row.at_us) ?? 0n,
    statementId: row.statement_id,
    elsewhere: row.elsewhere,
  }));
}

/** What the partner said of a movement, by its own reference. */
interface Said {
  readonly reference: string;
  readonly status: string;
  readonly amount_xof: number;
  readonly at_us: string | null;
}
/**
 * What the partner's messages last said for certain of the movements of `kind` that `which` chooses (a condition on `m`):
 * one in progress, or in a code nobody mapped, says nothing of what moved.
 */
const inMessages = (tx: Tx, { provider, environment }: Partner, kind: Movement["kind"], which: Sql) =>
  tx<Said[]>`
    SELECT DISTINCT ON (m.said ->> 'providerReference') m.said ->> 'providerReference' AS reference,
           m.said ->> 'status' AS status, (m.said ->> 'amount')::float8 AS amount_xof, m.said ->> 'effectiveAt' AS at_us
    FROM app.partner_message m
    WHERE m.provider = ${provider} AND m.environment = ${environment} AND m.said ->> 'kind' = ${kind}
      AND m.said ->> 'currency' = 'XOF' AND m.said ->> 'status' NOT IN ('pending', 'unknown') AND (${which})
    ORDER BY m.said ->> 'providerReference', m.received_at DESC, m.id DESC
  `;
/** A movement that moved, as the partner said it; nothing for one it said didn't, or no longer. */
function told(kind: Movement["kind"], row: Said): Told[] {
  const at = fromMicros(row.at_us);
  if (row.status !== "confirmed" || at === null) return [];
  const direction = kind === "collection" || kind === "repayment" ? "in" : "out";
  const { reference, amount_xof: amountXof } = row;
  return [{ reference, direction, amountXof, times: 1, parts: [], at, statementId: null, elsewhere: false }];
}
/** What statements have, and of the movements they don't, what the partner said. */
const withWords = (lines: readonly Told[], words: readonly Told[]): Told[] => [
  ...lines,
  ...words.filter(({ reference }) => !lines.some((line) => line.reference === reference)),
];
/** All that moved of one there; and, when it went in parts, each of them: the partner's word of it may say any. */
const sums = ({ amountXof, times, parts }: Told): readonly number[] => [
  amountXof * times,
  ...(parts.every((part) => part > 0) ? parts : []),
];
const isStated = ({ statementId, denied }: Told): boolean => statementId !== null && denied !== true;
/** Each of `lines`, with whether what the partner last said of it denies it. */
const denying = (lines: readonly Told[], words: readonly Said[]): Told[] =>
  lines.map((line) => {
    const last = words.find(({ reference }) => reference === line.reference);
    return last === undefined || (last.status === "confirmed" && sums(line).includes(last.amount_xof))
      ? line
      : { ...line, denied: true };
  });

/** The statement of each day `ours` moved on, among those that are here, by its day. */
async function statementsOf(
  tx: Tx,
  { provider, environment }: Partner,
  ours: readonly Ours[],
): Promise<ReadonlyMap<string, string>> {
  const days = [...new Set(ours.map(({ at }) => dayOf(at)))];
  if (days.length === 0) return new Map();
  const rows = await tx<{ day: string; id: string }[]>`
    SELECT day::text AS day, id FROM app.partner_statement
    WHERE provider = ${provider} AND environment = ${environment} AND day = ANY (${days}::date[])
  `;
  return new Map(rows.map(({ day, id }) => [day, id]));
}

// ---- What differs.

/**
 * What differs between what we have of a payment, a refund, a payout or a debt, and what the partner has. An instruction
 * of ours carried out again, for the same sum, is one movement there `times`, on the day of the last; for another sum, a
 * movement we don't have. What we wait for, and that its statements have in parts, isn't it yet, even when they add up.
 * One we recorded is missing there once the statement of its day is here, and not before, unless the partner denied it; or
 * when a statement has it for another shop. Where something was written off, all that moved there is compared.
 */
async function gapsOf(
  tx: Tx,
  partner: Partner,
  about: About,
  ours: readonly Ours[],
  theirs: readonly Told[],
): Promise<Gap[]> {
  const statements = await statementsOf(tx, partner, ours);
  const left = [...theirs];
  const gaps: Gap[] = [];
  /** Whether what's not our own movement of a refund or a payout may be written off, for all that this one says. */
  const besides =
    (about.refund_id === undefined && about.payout_id === undefined) ||
    ours.some(
      ({ reference, amountXof, recorded }) =>
        recorded &&
        amountXof > 0 &&
        theirs.some(
          (its) =>
            its.reference === reference && isStated(its) && !its.elsewhere && its.amountXof * its.times >= amountXof,
        ),
    );
  for (const { offXof: off = 0, ...own } of ours) {
    const mine = { ...own, amountXof: own.amountXof + off };
    const named = left.findIndex(({ reference }) => reference === mine.reference);
    // What we only asked for may have moved under a reference it never named.
    const place = named === -1 && !mine.recorded ? left.findIndex(({ elsewhere }) => !elsewhere) : named;
    const [its] = place === -1 ? [] : left.splice(place, 1);
    if (its === undefined || (its.elsewhere && own.amountXof > 0)) {
      const statementId = its?.statementId ?? statements.get(dayOf(mine.at)) ?? null;
      if (mine.recorded && (statementId !== null || mine.denied === true))
        gaps.push({ about, kind: "ours_only", ours: mine, told: null, statementId, stated: true });
      continue;
    }
    const instructed = about.movement === "refund" || about.movement === "payout";
    const again = left.filter(
      ({ amountXof, elsewhere }) =>
        instructed && !elsewhere && mine.recorded && amountXof === own.amountXof && amountXof === its.amountXof,
    );
    for (const one of again) left.splice(left.indexOf(one), 1);
    const times = again.reduce((sum, one) => sum + one.times, its.times);
    const statementId = again.reduce((id, one) => one.statementId ?? id, its.statementId);
    const stated = [its, ...again].every(isStated) && (own.amountXof > 0 || besides);
    const all = its.amountXof * times;
    if (off > 0) {
      if (all !== mine.amountXof)
        gaps.push({
          about,
          kind: "amount",
          ours: mine,
          told: { ...its, amountXof: all, times: 1 },
          statementId,
          stated,
        });
    } else if (
      mine.recorded ? all !== mine.amountXof : its.amountXof !== mine.amountXof || its.parts.length > its.times
    ) {
      const kind = mine.recorded && its.amountXof === mine.amountXof ? "twice" : "amount";
      const at = again.reduce((last, one) => (one.at > last ? one.at : last), its.at);
      gaps.push({ about, kind, ours: mine, told: { ...its, times, at }, statementId, stated });
    } else if (mine.denied === true)
      gaps.push({ about, kind: "ours_only", ours: mine, told: null, statementId: null, stated: true });
  }
  for (const one of left) {
    const { statementId } = one;
    gaps.push({ about, kind: "partner_only", ours: null, told: one, statementId, stated: isStated(one) && besides });
  }
  return gaps;
}

/** Those of a payment asked for and its repeats, or of a debit nobody asked for: what each took, and what was taken back. */
export async function gapsOfPayments(
  tx: Tx,
  partner: Partner,
  payments: readonly [Payment, ...Payment[]],
): Promise<Looked> {
  const [first] = payments;
  const ids = payments.map(({ id }) => id);
  const rows = await tx<
    {
      id: string;
      taken_us: string | null;
      reversed_us: string | null;
      asked_us: string;
      asked_xof: number | null;
      merchant_id: string | null;
    }[]
  >`
    SELECT p.id, ${us(tx, tx`d.taken_at`)} AS taken_us, ${us(tx, tx`p.reversed_at`)} AS reversed_us,
           ${us(tx, tx`coalesce(p.sent_at, p.started_at)`)} AS asked_us,
           (o.due_now_xof + o.buyer_fees_xof)::float8 AS asked_xof, b.merchant_id
    FROM app.payment p LEFT JOIN app.debit d ON d.id = p.debit_id LEFT JOIN app.paid_order o ON o.id = p.order_id
    LEFT JOIN app.branch b ON b.id = o.branch_id
    WHERE p.id = ANY (${ids})
  `;
  // Every movement it ever named for them; but one that's another payment's debit here isn't theirs.
  const words = await tx<{ named: string; elsewhere: boolean }[]>`
    SELECT DISTINCT e.provider_reference AS named, EXISTS (
             SELECT 1 FROM app.payment x
             WHERE x.provider = ${partner.provider} AND x.environment = ${partner.environment} AND x.debit_id IS NOT NULL
               AND x.provider_reference = e.provider_reference AND x.id <> ALL (${ids})) AS elsewhere
    FROM app.payment_event e WHERE e.payment_id = ANY (${ids}) AND e.provider_reference IS NOT NULL
  `;
  const names = [...words.map(({ named }) => named), ...payments.flatMap(({ providerReference: its }) => its ?? [])];
  const isTheirs = (reference: string) => !words.some(({ named, elsewhere }) => elsewhere && named === reference);
  const merchant = rows.find(({ id }) => id === first.id)?.merchant_id ?? null;
  const ours = first.orderId === null ? null : first.reference;
  const has = async (kind: "collection" | "reversal") => {
    const lines = await inStatements(tx, partner, kind, names, ours, merchant);
    return lines.filter(({ reference }) => isTheirs(reference));
  };
  // One taken for another shop is ours all the same, whichever its line names.
  const ofAnother = payments.flatMap(({ forAnotherShop, providerReference: its }) => (forAnotherShop && its) || []);
  const asKept = (line: Told): Told => (ofAnother.includes(line.reference) ? { ...line, elsewhere: false } : line);
  const [lines, backs] = [(await has("collection")).map(asKept), (await has("reversal")).map(asKept)];
  /** The line of a movement, taken out of `from`. */
  const lineOf = (from: Told[], reference: string): Told[] => {
    const place = from.findIndex((line) => line.reference === reference);
    return place === -1 ? [] : from.splice(place, 1);
  };

  const held = await heldOfEach(
    tx,
    payments.flatMap(({ debitId }) => debitId ?? []),
  );
  const gaps: Gap[] = [];
  for (const { id, debitId, providerReference: reference, takenXof: amountXof } of payments) {
    const row = rows.find((each) => each.id === id);
    const at = fromMicros(row?.taken_us);
    if (row === undefined || at === null || debitId === null || reference === null || amountXof === null) continue;
    const about = { movement: "payment", direction: "in", payment_id: id } as const;
    const line = lineOf(lines, reference);
    const recorded = { reference, amountXof, at, recorded: true };
    // One nobody asked for that its day's statement doesn't have, or has for another shop, is in our books alone.
    const lacks = line.every(({ elsewhere }) => elsewhere) && (await statementsOf(tx, partner, [recorded])).size > 0;
    const explained = (held.get(debitId)?.unexplained_funds ?? 0) === 0;
    const own = lacks || explained ? await gapsOf(tx, partner, about, [recorded], line) : [];
    // Once two people settled that it's there all the same, nobody has said yet whose it is.
    if (explained || (lacks && (await settledAsOurs(tx, partner, own)).size === 0)) gaps.push(...own);
    else {
      // Recorded as it came, and nobody has said yet whose it is: it differs from what we asked for, if we did.
      const { asked_xof: asked } = row;
      const askedAt = fromMicros(row.asked_us) ?? at;
      const [has] = line;
      const statementId = has?.statementId ?? null;
      const stated = statementId !== null;
      const its =
        has !== undefined && has.amountXof !== asked
          ? has
          : ({
              reference,
              direction: "in",
              amountXof,
              times: 1,
              parts: [],
              at,
              statementId,
              elsewhere: false,
            } as const);
      gaps.push(
        asked === null || asked === amountXof
          ? { about, kind: "partner_only", ours: null, told: its, statementId, stated }
          : {
              about,
              kind: "amount",
              ours: { reference, amountXof: asked, at: askedAt, recorded: false },
              told: its,
              statementId,
              stated,
            },
      );
    }
    const back = fromMicros(row.reversed_us);
    const reversal = back === null ? [] : [{ reference, amountXof, at: back, recorded: true }];
    const takenBack = { movement: "taken_back", direction: "out", payment_id: id } as const;
    gaps.push(...(await gapsOf(tx, partner, takenBack, reversal, lineOf(backs, reference))));
  }
  // Money it says moved under our reference, or was taken back, that no debit of ours is.
  const other = { payment_id: first.id } as const;
  gaps.push(...(await gapsOf(tx, partner, { movement: "payment", direction: "in", ...other }, [], lines)));
  gaps.push(...(await gapsOf(tx, partner, { movement: "taken_back", direction: "out", ...other }, [], backs)));
  return { gaps, names: names.filter(isTheirs) };
}

/** What a correction says of money that nothing of ours asked for: it left, a fee or a loss; or Mon Bro itself put it in. */
const WRITTEN_OFF = ["partner_fee", "loss"] as const;
const MON_BRO_S = ["own_money"] as const;
/**
 * What two people counted so of the movements of a kind that `which` chooses (a condition on `f`, of `app.difference`), by
 * the partner's references: nothing of ours asked for it, and our books have it since.
 */
async function writtenOff(
  tx: Tx,
  { provider, environment }: Partner,
  movement: DifferenceMovement,
  which: Sql,
  kinds: typeof WRITTEN_OFF | typeof MON_BRO_S = WRITTEN_OFF,
): Promise<readonly { readonly reference: string; readonly amountXof: number; readonly at: bigint }[]> {
  const rows = await tx<{ reference: string; amount_xof: number; at_us: string | null }[]>`
    SELECT f.provider_reference AS reference, sum(c.amount_xof)::float8 AS amount_xof, ${us(tx, tx`min(f.partner_at)`)} AS at_us
    FROM app.difference f JOIN app.correction c ON c.difference_id = f.id AND c.state = 'approved'
    WHERE f.provider = ${provider} AND f.environment = ${environment} AND f.movement = ${movement}
      AND c.kind = ANY (${[...kinds]}) AND (${which})
    GROUP BY f.provider_reference ORDER BY 1
  `;
  return rows.map(({ reference, amount_xof: amountXof, at_us: at }) => ({
    reference,
    amountXof,
    at: fromMicros(at) ?? 0n,
  }));
}
/** What we have, with what was written off: of a movement of ours, or of one that's nothing else here. */
const withWrittenOff = (ours: readonly Ours[], off: Awaited<ReturnType<typeof writtenOff>>): Ours[] => [
  ...off
    .filter(({ reference }) => !ours.some((its) => its.reference === reference))
    .map(({ reference, amountXof: offXof, at }) => ({ reference, amountXof: 0, offXof, at, recorded: true })),
  ...ours.map((its) => {
    const more = off.find(({ reference }) => reference === its.reference);
    return more === undefined ? its : { ...its, offXof: more.amountXof };
  }),
];

/** Those of a refund or a payout: once refused, or closed, what the partner has of it is a movement we don't. */
export async function gapsOfInstruction(
  tx: Tx,
  partner: Partner,
  table: InstructionTable,
  id: string,
): Promise<LookedInstruction> {
  const [its] = await tx<
    {
      reference: string;
      amount_xof: number;
      state: string;
      doubted: boolean;
      corrected: boolean;
      failed: boolean;
      provider_reference: string | null;
      confirmed_us: string | null;
      sent_us: string | null;
      payment_id: string | null;
      merchant_id: string | null;
    }[]
  >`
    SELECT i.reference, i.amount_xof::float8 AS amount_xof, i.state, i.provider_reference,
           coalesce(i.trouble IN ('mismatch', 'unknown_status'), false) AS doubted,
           EXISTS (SELECT 1 FROM app.difference f JOIN app.correction c ON c.difference_id = f.id
                   WHERE f.${tx(`${table}_id`)} = i.id AND c.state = 'approved') AS corrected,
           EXISTS (SELECT 1 FROM app.${tx(`${table}_event`)} e
                   WHERE e.${tx(`${table}_id`)} = i.id AND e.kind = 'failed') AS failed,
           ${us(tx, tx`i.confirmed_at`)} AS confirmed_us, ${us(tx, tx`i.sent_at`)} AS sent_us,
           ${
             table === "refund"
               ? tx`(SELECT p.id FROM app.payment p WHERE p.debit_id = i.debit_id) AS payment_id,
                    ${shopNamed(tx, tx`i.debit_id`)} AS merchant_id`
               : tx`NULL AS payment_id, i.merchant_id`
           }
    FROM app.${tx(table)} i WHERE i.id = ${id}
  `;
  if (its === undefined) throw new Error(`differences: no such ${table}`);
  const sentAt = fromMicros(its.sent_us);
  if (sentAt === null) return { gaps: [], names: [], theirs: [], corrected: false, own: null, waits: true };
  // What it last said for certain of each movement of this instruction: one in progress may be an older word come late.
  const words = await tx<Said[]>`
    SELECT DISTINCT ON (provider_reference) provider_reference AS reference, said AS status,
           amount_xof::float8 AS amount_xof, ${us(tx, tx`effective_at`)} AS at_us
    FROM app.${tx(`${table}_event`)}
    WHERE ${tx(`${table}_id`)} = ${id} AND provider_reference IS NOT NULL AND said NOT IN ('pending', 'unknown')
    ORDER BY provider_reference, seq DESC
  `;
  // Every movement it named of this instruction, in progress too.
  const named = await tx<{ reference: string }[]>`
    SELECT DISTINCT provider_reference AS reference FROM app.${tx(`${table}_event`)}
    WHERE ${tx(`${table}_id`)} = ${id} AND provider_reference IS NOT NULL ORDER BY 1
  `;
  const names = [...named.map(({ reference }) => reference), its.provider_reference].filter((name) => name !== null);
  const others = await tx<{ named: string }[]>`
    SELECT provider_reference AS named FROM app.${tx(table)}
    WHERE provider = ${partner.provider} AND environment = ${partner.environment} AND state = 'confirmed' AND id <> ${id}
      AND provider_reference = ANY (${names})
  `;
  const isIts = (reference: string) => !others.some(({ named }) => named === reference);
  const confirmedAt = its.state === "confirmed" ? fromMicros(its.confirmed_us) : null;
  const waits = (its.state === "submitted" || its.state === "exception") && !its.failed;
  const { amount_xof: amountXof } = its;
  const ours: Ours[] =
    confirmedAt !== null
      ? [{ reference: its.provider_reference, amountXof, at: confirmedAt, recorded: true }]
      : waits
        ? [{ reference: null, amountXof, at: sentAt, recorded: false }]
        : [];
  const due = confirmedAt !== null && (await statementsOf(tx, partner, ours)).size > 0;
  const theirs = withWords(
    denying(await inStatements(tx, partner, table, names, its.reference, its.merchant_id), words),
    // What was corrected stands against what it says, statement or not; but that it says what we have of our own movement
    // doesn't stand for the statement of its day, only that it says another sum.
    (its.doubted || its.corrected ? words : [])
      .flatMap((word) => told(table, word))
      .filter((word) => !due || word.reference !== its.provider_reference || word.amountXof !== amountXof),
  ).filter(({ reference }) => isIts(reference));
  const about: About = {
    movement: table,
    direction: "out",
    ...(table === "refund" ? { refund_id: id } : { payout_id: id }),
    ...(its.payment_id === null ? {} : { payment_id: its.payment_id }),
  };
  // Of its own movements, and of those that were nothing here before.
  const which = tx`f.${tx(`${table}_id`)} = ${id}
    OR (${ofNothing(tx)} AND f.provider_reference = ANY (${theirs.map(({ reference }) => reference)}))`;
  const all = withWrittenOff(ours, await writtenOff(tx, partner, table, which));
  const own = confirmedAt === null ? undefined : all.find(({ reference }) => reference === its.provider_reference);
  return {
    gaps: await gapsOf(tx, partner, about, all, theirs),
    names: names.filter(isIts),
    theirs,
    corrected: its.corrected,
    own: own === undefined ? null : { reference: own.reference, amountXof: own.amountXof + (own.offXof ?? 0) },
    waits,
  };
}

/** A movement of a refund or a payout that the partner's last word leaves in doubt. */
interface Doubt {
  readonly reference: string;
  /** What the partner has of it all the same, by its statements or an earlier word: 0 for nothing. */
  readonly amountXof: number;
  /** Whether that word is certain: our side kept, on the partner's written answer, then settles it (`keptAsSaid`). */
  readonly certain: boolean;
}
/** The words that say whether the money moved. One that came back did, and nobody has said yet what becomes of it. */
const CERTAIN: readonly string[] = ["confirmed", "failed", "not_received"];
/**
 * The movements of a refund or a payout that the partner's last word leaves in doubt: in progress, in a code nobody mapped,
 * or with another sum than its statements have; than ours, for our own movement that they don't have yet. Our own is in
 * doubt too once it came back, and any other then left nothing. Not one for which two people settled that our side is right,
 * as long as it says of it what it said then, or what we say (FQ127).
 */
export async function inDoubt(
  tx: Tx,
  partner: Partner,
  table: InstructionTable,
  id: string,
  looked?: LookedInstruction,
): Promise<readonly Doubt[]> {
  const { names, theirs, own, waits } = looked ?? (await gapsOfInstruction(tx, partner, table, id));
  const events = tx`app.${tx(`${table}_event`)} e WHERE e.${tx(`${table}_id`)} = ${id}`;
  const words = await tx<{ reference: string; said: string; amount_xof: number | null }[]>`
    SELECT named.reference, last.said, last.amount_xof::float8 AS amount_xof
    FROM (SELECT DISTINCT e.provider_reference AS reference FROM ${events} AND e.provider_reference = ANY (${[...names]})) named
    CROSS JOIN LATERAL (
      -- One in progress may be an older word come late.
      SELECT e.said, e.amount_xof FROM ${events} AND ${stillSaid(tx, table)}
        AND (e.provider_reference IS NULL OR e.provider_reference = named.reference)
      ORDER BY e.said = 'pending', e.seq DESC LIMIT 1) last
  `;
  const doubted: Doubt[] = [];
  for (const { reference, ...word } of words) {
    const its = theirs.find((one) => one.reference === reference);
    const has = its === undefined ? [0] : sums(its);
    const ours = own?.reference === reference;
    const certain = CERTAIN.includes(word.said);
    const left =
      word.said === "confirmed" ? word.amount_xof : certain || (word.said === "reversed" && !ours && !waits) ? 0 : null;
    if (left !== null && (ours && its?.statementId == null ? [own.amountXof] : has).includes(left)) continue;
    if (!(await keptAsSaid(tx, partner, table, id, reference)))
      doubted.push({ reference, amountXof: its?.amountXof ?? 0, certain });
  }
  return doubted;
}

/** Of the steps `e` of one: those that say something of it, but an answer nobody could read, once another came. */
const stillSaid = (tx: Tx, table: "payment" | InstructionTable) => tx`
  (e.said IS NOT NULL AND NOT (e.said = 'unknown' AND e.provider_reference IS NULL AND EXISTS (
     SELECT 1 FROM app.${tx(`${table}_event`)} x
     WHERE x.${tx(`${table}_id`)} = e.${tx(`${table}_id`)} AND x.kind = 'answered' AND x.seq > e.seq)))`;
/**
 * Whether two people settled that our side of a movement is right, on the partner's written word (FQ127), and it says of it
 * since, for certain, what it said then, or what either side of the difference they settled says. Anything else is in doubt,
 * and so is money that came back: what they settled was about the money that moved, and not about its return.
 */
export async function keptAsSaid(
  tx: Tx,
  { provider, environment }: Partner,
  table: "payment" | InstructionTable,
  id: string,
  reference: string,
): Promise<boolean> {
  const last = (until: Sql) => tx`(
    SELECT e.said, e.amount_xof FROM app.${tx(`${table}_event`)} e
    WHERE e.${tx(`${table}_id`)} = ${id} AND e.said <> 'pending' AND ${stillSaid(tx, table)}
      AND (e.provider_reference IS NULL OR e.provider_reference = ${reference}) AND ${until}
    ORDER BY e.seq DESC LIMIT 1)`;
  const [row] = await tx<[{ kept: boolean }]>`
    SELECT EXISTS (
      SELECT 1 FROM app.difference f JOIN app.correction c ON c.difference_id = f.id
      CROSS JOIN LATERAL ${last(tx`true`)} now
      LEFT JOIN LATERAL ${last(tx`e.at <= c.decided_at`)} before ON true
      WHERE f.provider = ${provider} AND f.environment = ${environment} AND f.movement = ${table}
        AND c.state = 'approved' AND c.kind = 'keep_ours'
        -- One carried out again, for the same sum, is another movement of the same difference.
        AND (f.provider_reference = ${reference} ${
          table === "payment"
            ? tx``
            : tx`OR (f.kind = 'twice' AND f.${tx(`${table}_id`)} = ${id} AND EXISTS (
                   SELECT 1 FROM app.${tx(`${table}_event`)} e
                   WHERE e.${tx(`${table}_id`)} = ${id} AND e.provider_reference = ${reference}
                     AND e.amount_xof = f.partner_xof))`
        })
        AND ((now.said = ANY (${[...CERTAIN]})
              AND ROW (now.said, now.amount_xof) IS NOT DISTINCT FROM ROW (before.said, before.amount_xof))
             OR CASE WHEN now.said = 'confirmed' THEN now.amount_xof WHEN now.said IN ('failed', 'not_received') THEN 0 END
                IN (coalesce(f.partner_xof * f.partner_times, 0),
                    CASE WHEN f.kind = 'twice' THEN f.partner_xof ELSE coalesce(f.partner_xof * f.partner_times, 0) END,
                    CASE WHEN f.provider_reference = ${reference} THEN coalesce(f.ours_xof, 0) ELSE 0 END))) AS kept
  `;
  return row.kept;
}

/** Those of what a shop gave back of a debt: what was counted, and what the partner told of and couldn't be. */
export async function gapsOfDebt(tx: Tx, partner: Partner, debtId: string): Promise<Looked> {
  const [debt] = await tx<{ reference: string; payment_id: string; merchant_id: string }[]>`
    SELECT s.reference, p.id AS payment_id, b.merchant_id
    FROM app.shop_debt s JOIN app.payment p ON p.debit_id = s.debit_id JOIN app.debit d ON d.id = s.debit_id
    JOIN app.paid_order o ON o.id = d.order_id JOIN app.branch b ON b.id = o.branch_id
    WHERE s.id = ${debtId}
  `;
  if (debt === undefined) throw new Error("differences: no such debt");
  const counted = await tx<{ reference: string; amount_xof: number; at_us: string; denied: boolean }[]>`
    SELECT provider_reference AS reference, returned_xof::float8 AS amount_xof, ${us(tx, tx`happened_at`)} AS at_us,
           app.repayment_denied(message_id) AS denied
    FROM app.shop_debt_return WHERE debt_id = ${debtId} ORDER BY happened_at, id
  `;
  const ours = counted.map(({ reference, amount_xof: amountXof, at_us: at, denied }) => ({
    reference,
    amountXof,
    at: BigInt(at),
    recorded: true,
    denied,
  }));
  const names = ours.map(({ reference }) => reference);
  const words = await inMessages(
    tx,
    partner,
    "repayment",
    tx`m.said ->> 'reference' = ${debt.reference} OR m.said ->> 'providerReference' = ANY (${names})`,
  );
  const theirs = withWords(
    await inStatements(tx, partner, "repayment", names, debt.reference, debt.merchant_id),
    // The word we counted it on doesn't stand for the statement that lacks it: only one of another sum, or not counted.
    words
      .flatMap((word) => told("repayment", word))
      .filter((word) => !ours.some((its) => its.reference === word.reference && its.amountXof === word.amountXof)),
  );
  const others = await tx<{ named: string }[]>`
    SELECT provider_reference AS named FROM app.shop_debt_return
    WHERE provider = ${partner.provider} AND environment = ${partner.environment} AND debt_id <> ${debtId}
      AND provider_reference = ANY (${theirs.map(({ reference }) => reference)})
  `;
  const its = theirs.filter(({ reference }) => !others.some(({ named }) => named === reference));
  const about = { movement: "shop_return", direction: "in", debt_id: debtId, payment_id: debt.payment_id } as const;
  return { gaps: await gapsOf(tx, partner, about, ours, its), names };
}

/** That of a movement nothing here is about: one of the partner's own, or one it names as nothing we have. */
export async function gapOfStray(
  tx: Tx,
  partner: Partner,
  kind: StatementLine["kind"],
  reference: string,
): Promise<Looked> {
  const lines = await inStatements(tx, partner, kind, [reference], null, null);
  const words =
    kind === "reversal" ? [] : await inMessages(tx, partner, kind, tx`m.said ->> 'providerReference' = ${reference}`);
  const [its] = withWords(
    denying(lines, words),
    words.flatMap((word) => told(kind === "reversal" ? "collection" : kind, word)),
  );
  const movement = MOVEMENT_OF[kind];
  const which = tx`${ofNothing(tx)} AND f.provider_reference = ${reference}`;
  const [off, own] = [
    await writtenOff(tx, partner, movement, which),
    await writtenOff(tx, partner, movement, which, MON_BRO_S),
  ];
  const sum = (each: typeof off) => each.reduce((all, { amountXof }) => all + amountXof, 0);
  const [gone, came] = [sum(off), sum(own)];
  const direction = its?.direction ?? (came > gone ? "in" : "out");
  // Our books have what was written off as gone, and what Mon Bro put in as come. Of what the partner has the other way,
  // all that came is money in, what we have as gone too; and all that left is money out, with what we have as come.
  const other = direction === "in" ? gone : came;
  const theirs =
    its === undefined || other === 0 ? its : { ...its, amountXof: its.amountXof * its.times + other, times: 1 };
  const ours = withWrittenOff([], direction === "in" ? own : off);
  const gaps = await gapsOf(tx, partner, { movement, direction }, ours, theirs === undefined ? [] : [theirs]);
  return { gaps, names: [] };
}

/** When a day begins, there and in Ouagadougou. */
const startOf = (day: string): bigint => BigInt(Date.parse(`${day}T00:00:00Z`)) * 1000n;
/**
 * What the account changed by with no line, night by night (./partner-account.ts), but for what two people wrote off, which
 * left our books too, or said that Mon Bro put in, which came into them; with every day of which that can be said. The same
 * sum the other way ends none by itself: in a campaign everyone pays the same price, so it may be somebody else's money.
 */
export async function gapsOfAccount(tx: Tx, partner: Partner): Promise<Looked & { readonly days: readonly string[] }> {
  const changes = await changesOf(tx, partner);
  const off = await writtenOff(tx, partner, "off_statement", tx`true`);
  const own = await writtenOff(tx, partner, "off_statement", tx`true`, MON_BRO_S);
  const of = (each: typeof off, day: string) => each.find(({ reference }) => reference === day)?.amountXof ?? 0;
  const left = changes.map((its) => ({ ...its, xof: its.xof + of(off, its.day) - of(own, its.day) }));
  const gaps = left
    .filter(({ xof }) => xof !== 0)
    .map(({ day, statementId, xof }): Gap => {
      const direction = xof > 0 ? "in" : "out";
      return {
        about: { movement: "off_statement", direction },
        kind: "partner_only",
        ours: null,
        told: {
          ...{ reference: day, direction, amountXof: Math.abs(xof), times: 1, parts: [] },
          ...{ at: startOf(day), statementId, elsewhere: false },
        },
        statementId,
        stated: direction === "out",
      };
    });
  return { gaps, names: [], days: changes.map(({ day }) => day) };
}

// ---- Kept.

interface Row {
  id: string;
  kind: DifferenceKind;
  movement: DifferenceMovement;
  provider_reference: string;
  direction: Way;
  payment_id: string | null;
  refund_id: string | null;
  payout_id: string | null;
  debt_id: string | null;
  statement_id: string | null;
  day: string;
  ours_reference: string | null;
  ours_xof: number | null;
  ours_us: string | null;
  ours_recorded: boolean | null;
  partner_xof: number | null;
  partner_times: number | null;
  partner_us: string | null;
  version: number;
  /** The last thing about asking the partner, in its history. */
  last: "asked" | "answered" | "no_answer" | null;
}

/** The movement a difference is about, by the partner's reference: one it hasn't named isn't one yet. */
const referenceOf = ({ ours, told: its }: Gap): string => {
  const reference = its?.reference ?? ours?.reference ?? null;
  if (reference === null) throw new Error("differences: a movement without the partner's reference");
  return reference;
};
const keyOf = (movement: DifferenceMovement, reference: string) => `${movement} ${reference}`;

/** What's written of it: both sides, and what it's about here. */
const columnsOf = ({ about, kind, ours, told: its }: Gap, now: ServerNow) => ({
  kind,
  payment_id: about.payment_id ?? null,
  refund_id: about.refund_id ?? null,
  payout_id: about.payout_id ?? null,
  debt_id: about.debt_id ?? null,
  day: dayOf(its?.at ?? ours?.at ?? now.epochMicroseconds),
  ours_reference: ours?.reference ?? null,
  ours_xof: ours?.amountXof ?? null,
  ours_at: ours === null ? null : pgInstant(ours.at),
  ours_recorded: ours?.recorded ?? null,
  partner_xof: its?.amountXof ?? null,
  partner_times: its?.times ?? null,
  partner_at: its === null ? null : pgInstant(its.at),
});
const SAME = [
  ...(["kind", "payment_id", "refund_id", "payout_id", "debt_id", "day", "ours_reference", "ours_xof"] as const),
  ...(["ours_recorded", "partner_xof", "partner_times"] as const),
];
/** Whether what's kept of one already says so. */
const saysSo = (row: Row, gap: Gap, now: ServerNow): boolean => {
  const next = columnsOf(gap, now);
  return (
    SAME.every((name) => row[name] === next[name]) &&
    fromMicros(row.ours_us) === (gap.ours?.at ?? null) &&
    fromMicros(row.partner_us) === (gap.told?.at ?? null) &&
    (gap.statementId === null || row.statement_id !== null)
  );
};

/** One step of a difference's history (the contract's DifferenceEvent). */
export interface DifferenceStep {
  readonly kind:
    | ("found" | "asked" | "answered" | "no_answer" | "followed" | "proof_added" | "given_back" | "settled")
    | ("proposed" | "approved" | "refused" | "outdated");
  readonly amountXof?: number;
  readonly times?: number;
  readonly proofs?: number;
  readonly byOperator?: string;
  readonly note?: string;
}
/** Adds one; its place in the history. */
export async function addDifferenceStep(tx: Tx, id: string, step: DifferenceStep, now: ServerNow): Promise<string> {
  const [row] = await tx<{ seq: string }[]>`
    INSERT INTO app.difference_event ${tx({
      difference_id: id,
      kind: step.kind,
      at: pgInstant(now.epochMicroseconds),
      amount_xof: step.amountXof ?? null,
      times: step.times ?? null,
      proofs: step.proofs ?? null,
      by_operator: step.byOperator ?? null,
      note: step.note ?? null,
    })} RETURNING seq::text AS seq
  `;
  if (row === undefined) throw new Error("differences: a step wasn't written");
  return row.seq;
}

/** Writes what changes on a difference as its lock found it. */
export async function changeDifference(
  tx: Tx,
  its: { readonly id: string; readonly version: number },
  now: ServerNow,
  columns: Columns,
): Promise<void> {
  const moved = await tx`
    UPDATE app.difference
    SET ${tx({ ...columns, version: its.version + 1 })},
        -- Someone may have followed it while the locks of what it's about were awaited.
        updated_at = greatest(updated_at, ${pgInstant(now.epochMicroseconds)}::timestamptz)
    WHERE id = ${its.id} AND version = ${its.version}
  `;
  if (moved.count !== 1) throw new Error("differences: the difference moved since it was read");
}

/**
 * What was proposed about one, by nobody else decided yet, no longer holds: something else came first (FQ127). Gives how
 * many versions the difference moved.
 */
export async function outdateProposed(
  tx: Tx,
  its: { readonly id: string; readonly version: number },
  now: ServerNow,
): Promise<number> {
  if (!(await outdate(tx, { difference: its.id }, now))) return 0;
  await addDifferenceStep(tx, its.id, { kind: "outdated" }, now);
  await changeDifference(tx, its, now, {});
  return 1;
}

/**
 * What settles one: the partner's word, or a later statement; its money going back to whoever paid it (./give-back.ts); or
 * an approved correction (./corrections.ts).
 */
export type SettledBy = "partner" | "given_back" | "correction";
/** Settles one, as its lock found it. What was proposed about it ends with it. */
export async function settleDifference(
  tx: Tx,
  its: { readonly id: string; readonly version: number },
  by: SettledBy,
  now: ServerNow,
): Promise<void> {
  const version = its.version + (await outdateProposed(tx, its, now));
  await changeDifference(tx, { id: its.id, version }, now, {
    settled_at: pgInstant(now.epochMicroseconds),
    settled_by: by,
  });
  await addDifferenceStep(tx, its.id, { kind: "settled" }, now);
  await said(tx, its.id, "settled", version + 1, now);
}

/**
 * Those of `gaps` for which two people settled that our side is right (FQ127), each with the difference they settled: the
 * same movement, with what each side had of it then. Anything else it says of that movement since is another difference.
 * So is money a shop gave back that a message denies again, and more that left than ours once it may be written off, when it
 * couldn't as it was approved (`stated`).
 */
export async function settledAsOurs(
  tx: Tx,
  { provider, environment }: Partner,
  gaps: readonly Gap[],
): Promise<ReadonlyMap<Gap, string>> {
  if (gaps.length === 0) return new Map();
  const rows = await tx<
    (Pick<Row, "id" | "movement" | "provider_reference" | "direction" | "kind" | "ours_xof" | "partner_xof"> &
      Pick<Row, "partner_times"> & { stated: boolean })[]
  >`
    SELECT f.id, f.movement, f.provider_reference, f.direction, f.kind, f.ours_xof::float8 AS ours_xof,
           f.partner_xof::float8 AS partner_xof, f.partner_times, c.stated
    FROM app.difference f JOIN app.correction c ON c.difference_id = f.id AND c.state = 'approved'
    WHERE f.provider = ${provider} AND f.environment = ${environment} AND c.kind = 'keep_ours'
      AND f.provider_reference = ANY (${gaps.map(referenceOf)})
    ORDER BY f.settled_at DESC, f.id COLLATE "C"
  `;
  const before = (gap: Gap) => (row: (typeof rows)[number]) =>
    keyOf(row.movement, row.provider_reference) === keyOf(gap.about.movement, referenceOf(gap)) &&
    row.direction === gap.about.direction &&
    row.kind === gap.kind &&
    row.ours_xof === (gap.ours?.amountXof ?? null) &&
    row.partner_xof === (gap.told?.amountXof ?? null) &&
    row.partner_times === (gap.told?.times ?? null);
  const found = new Map<Gap, string>();
  for (const gap of gaps) {
    if (gap.ours?.denied === true) continue;
    const { told: theirs, ours } = gap;
    const more =
      gap.about.direction === "out" && theirs !== null && theirs.amountXof * theirs.times > (ours?.amountXof ?? 0);
    const its = rows.filter(before(gap)).find(({ stated }) => stated || !more || !gap.stated);
    if (its !== undefined) found.set(gap, its.id);
  }
  return found;
}

const said = (tx: Tx, id: string, event: "opened" | "settled", version: number, now: ServerNow) =>
  outbox(tx, {
    type: `difference.${event}`,
    aggregateType: "difference",
    aggregateId: id,
    aggregateVersion: version,
    requestId: newId("req"),
    now,
    payload: { difference_id: id },
  });

/** Keeps that the statement in which `gap` was found shows it. */
async function shownIn(tx: Tx, { statementId }: Gap, id: string): Promise<void> {
  if (statementId !== null)
    await tx`
      INSERT INTO app.statement_difference (statement_id, difference_id) VALUES (${statementId}, ${id})
      ON CONFLICT DO NOTHING
    `;
}

async function open(tx: Tx, partner: Partner, gap: Gap, now: ServerNow): Promise<void> {
  const id = newId("dif");
  const at = pgInstant(now.epochMicroseconds);
  for (let draw = 0; draw < REFERENCE_DRAWS; draw += 1) {
    const made = await tx`
      INSERT INTO app.difference ${tx({
        id,
        reference: drawReference(),
        provider: partner.provider,
        environment: partner.environment,
        simulated: partner.simulated,
        movement: gap.about.movement,
        provider_reference: referenceOf(gap),
        direction: gap.about.direction,
        statement_id: gap.statementId,
        ...columnsOf(gap, now),
        opened_at: at,
        updated_at: at,
        version: 1,
      })}
      ON CONFLICT (reference) DO NOTHING RETURNING 1
    `;
    if (made.length === 0) continue;
    await shownIn(tx, gap, id);
    await addDifferenceStep(tx, id, { kind: "found" }, now);
    await said(tx, id, "opened", 1, now);
    return;
  }
  throw new Error("differences: no free reference after every draw");
}

/** What the partner answered of one of them: how many times its record says that it moved, and the sum each time. */
function answered(row: Row, movements: readonly Movement[]): DifferenceStep {
  const moved = movements.filter(({ status }) => status === (row.movement === "taken_back" ? "reversed" : "confirmed"));
  const its = moved.filter(({ amount, providerReference }) =>
    row.kind === "twice" ? amount === row.partner_xof : providerReference === row.provider_reference,
  );
  const [first] = its;
  return { kind: "answered", times: its.length, ...(first === undefined ? {} : { amountXof: first.amount }) };
}

/**
 * Brings the differences that `which` chooses (a condition on `f`, of `app.difference`) to what differs now; and one that
 * was about nothing here, whose movement is one of these by now. The answer that was asked for is written in the history of
 * each. The first statement that showed one stays the one that did. Gives whether nothing differs any more, but for what two
 * people settled.
 */
async function bring(
  tx: Tx,
  partner: Partner,
  which: Sql,
  movements: readonly DifferenceMovement[],
  { gaps: all, names }: Looked,
  now: ServerNow,
  word: Word | null,
): Promise<boolean> {
  const settled = await settledAsOurs(tx, partner, all);
  const gaps = all.filter((gap) => !settled.has(gap));
  // A statement that comes after still shows it: its day doesn't agree, and what differs is settled.
  for (const [gap, id] of settled) await shownIn(tx, gap, id);
  const byKey = new Map(gaps.map((gap) => [keyOf(gap.about.movement, referenceOf(gap)), gap]));
  const known = movements.flatMap((movement) => names.map((name) => keyOf(movement, name)));
  const rows = await tx<Row[]>`
    SELECT f.id, f.kind, f.movement, f.provider_reference, f.direction, f.payment_id, f.refund_id, f.payout_id, f.debt_id,
           f.statement_id, f.day::text AS day, f.ours_reference, f.ours_xof::float8 AS ours_xof,
           ${us(tx, tx`f.ours_at`)} AS ours_us, f.ours_recorded, f.partner_xof::float8 AS partner_xof, f.partner_times,
           ${us(tx, tx`f.partner_at`)} AS partner_us, f.version,
           (SELECT e.kind FROM app.difference_event e
            WHERE e.difference_id = f.id AND e.kind IN ('asked', 'answered', 'no_answer') ORDER BY e.seq DESC LIMIT 1) AS last
    FROM app.difference f
    WHERE f.provider = ${partner.provider} AND f.environment = ${partner.environment} AND f.settled_at IS NULL
      AND ((${which}) OR f.movement || ' ' || f.provider_reference = ANY (${[...byKey.keys()]})
           OR (${ofNothing(tx)} AND f.movement || ' ' || f.provider_reference = ANY (${known})))
    ORDER BY f.id COLLATE "C" FOR UPDATE OF f
  `;
  for (const row of rows) {
    let { version } = row;
    const change = async (columns: Columns) => {
      await changeDifference(tx, { id: row.id, version }, now, columns);
      version += 1;
    };
    const its = word?.from === "record" ? word.movements : undefined;
    if (its !== undefined && (row.last === "asked" || (row.last === "no_answer" && its !== null))) {
      // An answer that can't be read says no more than none.
      await addDifferenceStep(tx, row.id, its === null ? { kind: "no_answer" } : answered(row, its), now);
      await change({});
    }
    const key = keyOf(row.movement, row.provider_reference);
    const gap = byKey.get(key);
    // One whose money now went the other way is another difference.
    if (gap === undefined || gap.about.direction !== row.direction) {
      await settleDifference(tx, { id: row.id, version }, "partner", now);
      continue;
    }
    byKey.delete(key);
    if (!saysSo(row, gap, now)) {
      // What someone proposed was about what it said before: another sum, or another movement.
      const next = columnsOf(gap, now);
      if (SAME.some((name) => name !== "day" && row[name] !== next[name]))
        version += await outdateProposed(tx, { id: row.id, version }, now);
      await change({ ...next, statement_id: row.statement_id ?? gap.statementId });
    }
    await shownIn(tx, gap, row.id);
  }
  for (const gap of byKey.values()) await open(tx, partner, gap, now);
  return gaps.length === 0;
}

// ---- Each subject (./difference-subjects.ts finds and locks them).

/** A payment asked for with those that repeat it, or that of a debit nobody asked for. */
export const examinePayments = async (
  tx: Tx,
  partner: Partner,
  payments: readonly [Payment, ...Payment[]],
  now: ServerNow,
  word: Word | null = null,
): Promise<boolean> =>
  bring(
    tx,
    partner,
    tx`f.movement IN ('payment', 'taken_back') AND f.payment_id = ANY (${payments.map(({ id }) => id)})`,
    ["payment", "taken_back"],
    await gapsOfPayments(tx, partner, payments),
    now,
    word,
  );

/**
 * A refund or a payout. Gives whether two people corrected what differed of it, and nothing of it is in doubt since: no
 * difference, and no word of the partner's.
 */
export async function examineInstruction(
  tx: Tx,
  partner: Partner,
  table: InstructionTable,
  id: string,
  now: ServerNow,
  word: Word | null = null,
): Promise<boolean> {
  const looked = await gapsOfInstruction(tx, partner, table, id);
  const agrees = await bring(tx, partner, tx`f.${tx(`${table}_id`)} = ${id}`, [table], looked, now, word);
  return agrees && looked.corrected && (await inDoubt(tx, partner, table, id, looked)).length === 0;
}

/** What a shop gave back of a debt. */
export const examineDebt = async (tx: Tx, partner: Partner, debtId: string, now: ServerNow): Promise<boolean> =>
  bring(tx, partner, tx`f.debt_id = ${debtId}`, ["shop_return"], await gapsOfDebt(tx, partner, debtId), now, null);

/** The lock of a movement nothing here is about, or not yet: two words of it come one after the other. */
export const strayLock = (tx: Tx, { provider, environment }: Partner, reference: string) =>
  tx`SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(${`partner ${provider} ${environment} ${reference}`}, 0))`;
/** Locks its open difference, which a word that names the movement for something here may be changing. */
export const lockStray = (tx: Tx, { provider, environment }: Partner, kind: StatementLine["kind"], reference: string) =>
  tx`SELECT 1 FROM app.difference WHERE provider = ${provider} AND environment = ${environment}
       AND movement = ${MOVEMENT_OF[kind]} AND provider_reference = ${reference} AND settled_at IS NULL FOR UPDATE`;
/** Whether what left by the movement of an open difference may be written off, as it's compared now (`Gap.stated`). */
export async function hasStated(
  tx: Tx,
  partner: Partner,
  { movement, provider_reference: reference }: Pick<Row, "movement" | "provider_reference">,
  about: { readonly kind: InstructionTable; readonly id: string } | null,
): Promise<boolean> {
  const { gaps } =
    about !== null
      ? await gapsOfInstruction(tx, partner, about.kind, about.id)
      : movement === "off_statement"
        ? await gapsOfAccount(tx, partner)
        : await gapOfStray(tx, partner, KIND_OF[movement], reference);
  const key = keyOf(movement, reference);
  return gaps.some((gap) => gap.stated && keyOf(gap.about.movement, referenceOf(gap)) === key);
}

/** Whether the statement of each day until that of `s` (a table's alias) is here and compared. */
const eachDayCompared = (tx: Tx, partner: Partner) => tx`NOT EXISTS (
  SELECT 1 FROM generate_series(${firstDay(tx, partner)}, s.day, interval '1 day') g (day)
  WHERE NOT EXISTS (
    SELECT 1 FROM app.partner_statement w
    WHERE w.provider = s.provider AND w.environment = s.environment AND w.day = g.day::date AND w.compared_at IS NOT NULL))`;
/**
 * Whether the partner holds less than our books by all of what one says left with no line (T38, T40), so that writing it off
 * never brings them below what it holds: else they have it as gone already, by a refund it put on no statement for example.
 * As the last day it gave ended, with what we posted of it since, and past what the other open differences explain. Not
 * while one of those says that it holds more than we count, since that may be this very money; nor before the statement of
 * each day until then is here and compared, since it may explain some of it. What two people kept as ours may hide some of
 * it too: ./kept-ours.ts says so.
 */
export async function lacksIt(
  tx: Tx,
  partner: Partner,
  { id, xof }: { readonly id: string; readonly xof: number },
): Promise<boolean> {
  const { provider, environment } = partner;
  const [row] = await tx<{ lacks: boolean }[]>`
    SELECT NOT others.more AND ${eachDayCompared(tx, partner)}
           AND d.closing_xof - s.closing_xof + since.xof + others.less >= ${xof} AS lacks
    FROM (SELECT provider, environment, day, closing_xof FROM app.partner_statement
          WHERE provider = ${provider} AND environment = ${environment} ORDER BY day DESC LIMIT 1) s
    JOIN app.account_day d ON d.provider = s.provider AND d.environment = s.environment AND d.day = s.day
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(m.change_xof), 0) AS xof FROM app.account_move m
      WHERE m.provider = s.provider AND m.environment = s.environment AND (m.side = 'corrected' OR m.day <= s.day)
        AND NOT EXISTS (SELECT 1 FROM app.account_day_entry e WHERE e.entry_id = m.entry_id)) since
    CROSS JOIN LATERAL (
      SELECT coalesce(sum(held.more) FILTER (WHERE held.more < 0), 0) AS less, coalesce(bool_or(held.more > 0), false) AS more
      FROM app.difference f CROSS JOIN LATERAL (SELECT ${heldMore(tx)} AS more) held
      WHERE f.provider = s.provider AND f.environment = s.environment AND f.settled_at IS NULL AND f.id <> ${id}) others
  `;
  return row?.lacks === true;
}

/**
 * Whether what came in for nothing of ours may be answered (T38, T40). Not before the statement of each day until the last
 * one is here and compared, since one of them may explain it; nor while an open difference says that a payment our books
 * have, or what a shop gave back, never came or not whole: it may be that very money. Once two people have settled that
 * one, only a proof can tell whether this is that money or Mon Bro's own.
 */
export async function nothingElseCame(tx: Tx, partner: Partner): Promise<boolean> {
  const { provider, environment } = partner;
  const [row] = await tx<{ nothing_else: boolean }[]>`
    SELECT ${eachDayCompared(tx, partner)} AND NOT EXISTS (
             SELECT 1 FROM app.difference f
             WHERE f.provider = s.provider AND f.environment = s.environment AND f.settled_at IS NULL
               AND f.direction = 'in' AND NOT ${ofNothing(tx)} AND ${heldMore(tx)} < 0) AS nothing_else
    FROM (SELECT provider, environment, day FROM app.partner_statement
          WHERE provider = ${provider} AND environment = ${environment} ORDER BY day DESC LIMIT 1) s
  `;
  return row?.nothing_else === true;
}

/** A movement nothing here is about. */
export const examineStray = async (
  tx: Tx,
  partner: Partner,
  kind: StatementLine["kind"],
  reference: string,
  now: ServerNow,
): Promise<boolean> =>
  bring(
    tx,
    partner,
    tx`f.movement = ${MOVEMENT_OF[kind]} AND f.provider_reference = ${reference}`,
    [],
    await gapOfStray(tx, partner, kind, reference),
    now,
    null,
  );

/** What the account at the partner changed by between two of its statements, with no line (`accountLock` held). */
export async function examineAccount(tx: Tx, partner: Partner, now: ServerNow): Promise<boolean> {
  const { days, ...looked } = await gapsOfAccount(tx, partner);
  // One of a day whose statement before is missing stays as it is until that one comes.
  const which = tx`f.movement = 'off_statement' AND f.provider_reference = ANY (${[...days]})`;
  return bring(tx, partner, which, [], looked, now, null);
}
