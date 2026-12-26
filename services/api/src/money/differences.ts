// The differences between the partner's books and ours (the contract's StudioDifference; spec §16, §19; S12; F13; T24, T34,
// T40, T42, T55; ADR-077; docs/plans/stage-4-reconciliation.md section 4). `examine…` says, for a payment, a refund, a
// payout, a shop's debt or a movement nothing here is about, what each side has for each of its movements, and what
// differs: from the database alone, as it is under the locks its own words take. Then it opens what's new, brings up to
// date what's open, and settles what no longer differs. It posts nothing, and doing it twice changes nothing.
//
// - Ours is what we recorded on the partner's word, or only what we asked for while that isn't settled.
// - Theirs is what a statement has; of a movement no statement has yet, what the partner last told us of it.
// - What a statement shows, the partner's own answer doesn't settle: it then contradicts itself. A later statement does,
//   or our side taking what it says.
//
// Whoever calls one holds the locks its subject's own words take, and read the clock after them (T1, T24).

import type postgres from "postgres";
import { outbox } from "../command.ts";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import type { ServerNow } from "../time/clock.ts";
import { dayOf, fromMicros, pgInstant } from "../time/instants.ts";
import type { InstructionTable } from "./instructions.ts";
import { heldOfEach } from "./journal.ts";
import type { Word } from "./partner-talk.ts";
import type { Movement, StatementLine } from "./partner.ts";
import type { Columns, Partner, Payment } from "./payments.ts";
import { us, type Sql } from "./reads.ts";

type Tx = postgres.TransactionSql;
type Way = "in" | "out";

/** The contract's MovementKind. */
export type DifferenceMovement = "payment" | "refund" | "payout" | "taken_back" | "shop_return" | "fee" | "other";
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
}
/** A movement as the partner has it. */
interface Told {
  readonly reference: string;
  readonly direction: Way;
  /** Its sum, each time. */
  readonly amountXof: number;
  readonly times: number;
  readonly at: bigint;
  /** The last statement that has it. */
  readonly statementId: string | null;
  /** Whether that statement names another shop than ours: it's then another movement than ours, under its reference. */
  readonly elsewhere: boolean;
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
interface Gap {
  readonly about: About;
  readonly kind: DifferenceKind;
  readonly ours: Ours | null;
  readonly told: Told | null;
  readonly statementId: string | null;
}
/** What differs of a payment, a refund, a payout or a debt, and the partner's references for each movement it has. */
interface Looked {
  readonly gaps: readonly Gap[];
  readonly names: readonly string[];
}

/** An open difference `f` whose movement was nothing here. */
export const ofNothing = (tx: Tx) =>
  tx`(f.payment_id IS NULL AND f.refund_id IS NULL AND f.payout_id IS NULL AND f.debt_id IS NULL)`;

/**
 * Whether a difference `f` says that the partner may hold less of its payment's money than we count: less came in, or more
 * went out. Only what we recorded is counted: a sum only asked for isn't there.
 */
export const partnerHoldsLess = (tx: Tx) => tx`
  (f.settled_at IS NULL AND CASE f.direction WHEN 'in' THEN 1 ELSE -1 END
     * (coalesce(f.partner_xof * f.partner_times, 0) - CASE WHEN f.ours_recorded THEN f.ours_xof ELSE 0 END) < 0)`;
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
           ${us(tx, tx`m.at`)} AS at_us, m.statement_id, m.elsewhere
    FROM (
      SELECT l.provider_reference AS reference, min(l.amount_xof) AS each, count(*) AS lines, min(l.effective_at) AS at,
             sum(CASE l.direction WHEN 'in' THEN l.amount_xof ELSE -l.amount_xof END) AS moved,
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
    at: fromMicros(row.at_us) ?? 0n,
    statementId: row.statement_id,
    elsewhere: row.elsewhere,
  }));
}

/**
 * What the partner's messages last told for certain of the movements of `kind` that `which` chooses (a condition on `m`),
 * by its own reference: one in progress, or in a code nobody mapped, says nothing of what moved.
 */
async function inMessages(
  tx: Tx,
  { provider, environment }: Partner,
  kind: Movement["kind"],
  which: Sql,
): Promise<Told[]> {
  const rows = await tx<{ reference: string; status: string; amount_xof: number; at_us: string | null }[]>`
    SELECT DISTINCT ON (m.said ->> 'providerReference') m.said ->> 'providerReference' AS reference,
           m.said ->> 'status' AS status, (m.said ->> 'amount')::float8 AS amount_xof, m.said ->> 'effectiveAt' AS at_us
    FROM app.partner_message m
    WHERE m.provider = ${provider} AND m.environment = ${environment} AND m.said ->> 'kind' = ${kind}
      AND m.said ->> 'currency' = 'XOF' AND m.said ->> 'status' NOT IN ('pending', 'unknown') AND (${which})
    ORDER BY m.said ->> 'providerReference', m.received_at DESC, m.id DESC
  `;
  return rows.flatMap((row) => told(kind, row));
}
/** A movement that moved, as the partner said it; nothing for one it said didn't, or no longer. */
function told(
  kind: Movement["kind"],
  row: { readonly reference: string; status: string; amount_xof: number; at_us: string | null },
): Told[] {
  const at = fromMicros(row.at_us);
  if (row.status !== "confirmed" || at === null) return [];
  const direction = kind === "collection" || kind === "repayment" ? "in" : "out";
  const { reference, amount_xof: amountXof } = row;
  return [{ reference, direction, amountXof, times: 1, at, statementId: null, elsewhere: false }];
}
/** What statements have, and of the movements they don't, what the partner said. */
const withWords = (lines: readonly Told[], words: readonly Told[]): Told[] => [
  ...lines,
  ...words.filter(({ reference }) => !lines.some((line) => line.reference === reference)),
];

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
 * of ours carried out again, for the same sum, is one movement there `times`; for another sum, a movement we don't have.
 * One we recorded is missing there once the statement of its day is here, and not before, unless the partner denied it; or
 * when a statement has it for another shop.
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
  for (const mine of ours) {
    const own = left.findIndex(({ reference }) => reference === mine.reference);
    // What we only asked for may have moved under a reference it never named.
    const place = own === -1 && !mine.recorded ? left.findIndex(({ elsewhere }) => !elsewhere) : own;
    const [its] = place === -1 ? [] : left.splice(place, 1);
    if (its === undefined || its.elsewhere) {
      const statementId = its?.statementId ?? statements.get(dayOf(mine.at)) ?? null;
      if (mine.recorded && (statementId !== null || mine.denied === true))
        gaps.push({ about, kind: "ours_only", ours: mine, told: null, statementId });
      continue;
    }
    const instructed = about.movement === "refund" || about.movement === "payout";
    const again = left.filter(
      ({ amountXof, elsewhere }) =>
        instructed && !elsewhere && mine.recorded && amountXof === mine.amountXof && amountXof === its.amountXof,
    );
    for (const one of again) left.splice(left.indexOf(one), 1);
    const times = again.reduce((sum, one) => sum + one.times, its.times);
    const statementId = again.reduce((id, one) => one.statementId ?? id, its.statementId);
    if (its.amountXof !== mine.amountXof || (times > 1 && mine.recorded)) {
      const kind = its.amountXof === mine.amountXof ? "twice" : "amount";
      gaps.push({ about, kind, ours: mine, told: { ...its, times }, statementId });
    } else if (mine.denied === true) gaps.push({ about, kind: "ours_only", ours: mine, told: null, statementId: null });
  }
  for (const one of left)
    gaps.push({ about, kind: "partner_only", ours: null, told: one, statementId: one.statementId });
  return gaps;
}

/** Those of a payment asked for and its repeats, or of a debit nobody asked for: what each took, and what was taken back. */
async function gapsOfPayments(tx: Tx, partner: Partner, payments: readonly [Payment, ...Payment[]]): Promise<Looked> {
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
  const [lines, backs] = [await has("collection"), await has("reversal")];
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
    if (lacks || (held.get(debitId)?.unexplained_funds ?? 0) === 0)
      gaps.push(...(await gapsOf(tx, partner, about, [recorded], line)));
    else {
      // Recorded as it came, and nobody has said yet whose it is: it differs from what we asked for, if we did.
      const { asked_xof: asked } = row;
      const askedAt = fromMicros(row.asked_us) ?? at;
      const [has] = line;
      const statementId = has?.statementId ?? null;
      const its =
        has !== undefined && has.amountXof !== asked
          ? has
          : ({ reference, direction: "in", amountXof, times: 1, at, statementId, elsewhere: false } as const);
      gaps.push(
        asked === null || asked === amountXof
          ? { about, kind: "partner_only", ours: null, told: its, statementId }
          : {
              about,
              kind: "amount",
              ours: { reference, amountXof: asked, at: askedAt, recorded: false },
              told: its,
              statementId,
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

/** Those of a refund or a payout: once refused, or closed, what the partner has of it is a movement we don't. */
async function gapsOfInstruction(tx: Tx, partner: Partner, table: InstructionTable, id: string): Promise<Looked> {
  const [its] = await tx<
    {
      reference: string;
      amount_xof: number;
      state: string;
      doubted: boolean;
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
           EXISTS (SELECT 1 FROM app.${tx(`${table}_event`)} e
                   WHERE e.${tx(`${table}_id`)} = i.id AND e.kind = 'failed') AS failed,
           ${us(tx, tx`i.confirmed_at`)} AS confirmed_us, ${us(tx, tx`i.sent_at`)} AS sent_us,
           ${
             table === "refund"
               ? tx`(SELECT p.id FROM app.payment p WHERE p.debit_id = i.debit_id) AS payment_id,
                    (SELECT b.merchant_id FROM app.debit d JOIN app.paid_order o ON o.id = d.order_id
                     JOIN app.branch b ON b.id = o.branch_id WHERE d.id = i.debit_id) AS merchant_id`
               : tx`NULL AS payment_id, i.merchant_id`
           }
    FROM app.${tx(table)} i WHERE i.id = ${id}
  `;
  if (its === undefined) throw new Error(`differences: no such ${table}`);
  const sentAt = fromMicros(its.sent_us);
  if (sentAt === null) return { gaps: [], names: [] };
  // What it last said for certain of each movement of this instruction: one in progress may be an older word come late.
  const words = await tx<{ reference: string; status: string; amount_xof: number; at_us: string | null }[]>`
    SELECT DISTINCT ON (provider_reference) provider_reference AS reference, said AS status,
           amount_xof::float8 AS amount_xof, ${us(tx, tx`effective_at`)} AS at_us
    FROM app.${tx(`${table}_event`)}
    WHERE ${tx(`${table}_id`)} = ${id} AND provider_reference IS NOT NULL AND said NOT IN ('pending', 'unknown')
    ORDER BY provider_reference, seq DESC
  `;
  const names = [...words.map(({ reference }) => reference), its.provider_reference].filter((name) => name !== null);
  const others = await tx<{ named: string }[]>`
    SELECT provider_reference AS named FROM app.${tx(table)}
    WHERE provider = ${partner.provider} AND environment = ${partner.environment} AND state = 'confirmed' AND id <> ${id}
      AND provider_reference = ANY (${names})
  `;
  const isIts = (reference: string) => !others.some(({ named }) => named === reference);
  const theirs = withWords(
    await inStatements(tx, partner, table, names, its.reference, its.merchant_id),
    its.doubted ? words.flatMap((word) => told(table, word)) : [],
  ).filter(({ reference }) => isIts(reference));
  const confirmedAt = its.state === "confirmed" ? fromMicros(its.confirmed_us) : null;
  const waits = (its.state === "submitted" || its.state === "exception") && !its.failed;
  const { amount_xof: amountXof } = its;
  const ours: Ours[] =
    confirmedAt !== null
      ? [{ reference: its.provider_reference, amountXof, at: confirmedAt, recorded: true }]
      : waits
        ? [{ reference: null, amountXof, at: sentAt, recorded: false }]
        : [];
  const about: About = {
    movement: table,
    direction: "out",
    ...(table === "refund" ? { refund_id: id } : { payout_id: id }),
    ...(its.payment_id === null ? {} : { payment_id: its.payment_id }),
  };
  return { gaps: await gapsOf(tx, partner, about, ours, theirs), names: names.filter(isIts) };
}

/** Those of what a shop gave back of a debt: what was counted, and what the partner told of and couldn't be. */
async function gapsOfDebt(tx: Tx, partner: Partner, debtId: string): Promise<Looked> {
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
    words.filter((word) => !ours.some((its) => its.reference === word.reference && its.amountXof === word.amountXof)),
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
async function gapOfStray(tx: Tx, partner: Partner, kind: StatementLine["kind"], reference: string): Promise<Looked> {
  const lines = await inStatements(tx, partner, kind, [reference], null, null);
  const words =
    kind === "reversal" ? [] : await inMessages(tx, partner, kind, tx`m.said ->> 'providerReference' = ${reference}`);
  const [its] = withWords(lines, words);
  if (its === undefined) return { gaps: [], names: [] };
  const about = { movement: MOVEMENT_OF[kind], direction: its.direction };
  return { gaps: await gapsOf(tx, partner, about, [], [its]), names: [] };
}

// ---- Kept.

interface Row {
  id: string;
  kind: DifferenceKind;
  movement: DifferenceMovement;
  provider_reference: string;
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
  readonly kind: "found" | "asked" | "answered" | "no_answer" | "followed" | "proof_added" | "given_back" | "settled";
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

/** What settles one: the partner's word, or a later statement; or its money going back to whoever paid it (./give-back.ts). */
export type SettledBy = "partner" | "given_back";
/** Settles one, as its lock found it. */
export async function settleDifference(
  tx: Tx,
  its: { readonly id: string; readonly version: number },
  by: SettledBy,
  now: ServerNow,
): Promise<void> {
  await changeDifference(tx, its, now, { settled_at: pgInstant(now.epochMicroseconds), settled_by: by });
  await addDifferenceStep(tx, its.id, { kind: "settled" }, now);
  await said(tx, its.id, "settled", its.version + 1, now);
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
 * each. The first statement that showed one stays the one that did.
 */
async function bring(
  tx: Tx,
  partner: Partner,
  which: Sql,
  movements: readonly DifferenceMovement[],
  { gaps, names }: Looked,
  now: ServerNow,
  word: Word | null,
): Promise<void> {
  const byKey = new Map(gaps.map((gap) => [keyOf(gap.about.movement, referenceOf(gap)), gap]));
  const known = movements.flatMap((movement) => names.map((name) => keyOf(movement, name)));
  const rows = await tx<Row[]>`
    SELECT f.id, f.kind, f.movement, f.provider_reference, f.payment_id, f.refund_id, f.payout_id, f.debt_id,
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
    byKey.delete(key);
    if (gap === undefined) {
      await settleDifference(tx, { id: row.id, version }, "partner", now);
      continue;
    }
    if (!saysSo(row, gap, now))
      await change({ ...columnsOf(gap, now), statement_id: row.statement_id ?? gap.statementId });
    await shownIn(tx, gap, row.id);
  }
  for (const gap of byKey.values()) await open(tx, partner, gap, now);
}

// ---- Each subject (./difference-subjects.ts finds and locks them).

/** A payment asked for with those that repeat it, or that of a debit nobody asked for. */
export const examinePayments = async (
  tx: Tx,
  partner: Partner,
  payments: readonly [Payment, ...Payment[]],
  now: ServerNow,
  word: Word | null = null,
): Promise<void> =>
  bring(
    tx,
    partner,
    tx`f.movement IN ('payment', 'taken_back') AND f.payment_id = ANY (${payments.map(({ id }) => id)})`,
    ["payment", "taken_back"],
    await gapsOfPayments(tx, partner, payments),
    now,
    word,
  );

/** A refund or a payout. */
export const examineInstruction = async (
  tx: Tx,
  partner: Partner,
  table: InstructionTable,
  id: string,
  now: ServerNow,
  word: Word | null = null,
): Promise<void> =>
  bring(
    tx,
    partner,
    tx`f.${tx(`${table}_id`)} = ${id}`,
    [table],
    await gapsOfInstruction(tx, partner, table, id),
    now,
    word,
  );

/** What a shop gave back of a debt. */
export const examineDebt = async (tx: Tx, partner: Partner, debtId: string, now: ServerNow): Promise<void> =>
  bring(tx, partner, tx`f.debt_id = ${debtId}`, ["shop_return"], await gapsOfDebt(tx, partner, debtId), now, null);

/** The lock of a movement nothing here is about, or not yet: two words of it come one after the other. */
export const strayLock = (tx: Tx, { provider, environment }: Partner, reference: string) =>
  tx`SELECT pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(${`partner ${provider} ${environment} ${reference}`}, 0))`;
/** Locks its open difference, which a word that names the movement for something here may be changing. */
export const lockStray = (tx: Tx, { provider, environment }: Partner, kind: StatementLine["kind"], reference: string) =>
  tx`SELECT 1 FROM app.difference WHERE provider = ${provider} AND environment = ${environment}
       AND movement = ${MOVEMENT_OF[kind]} AND provider_reference = ${reference} AND settled_at IS NULL FOR UPDATE`;
/** A movement nothing here is about. */
export const examineStray = async (
  tx: Tx,
  partner: Partner,
  kind: StatementLine["kind"],
  reference: string,
  now: ServerNow,
): Promise<void> =>
  bring(
    tx,
    partner,
    tx`f.movement = ${MOVEMENT_OF[kind]} AND f.provider_reference = ${reference}`,
    [],
    await gapOfStray(tx, partner, kind, reference),
    now,
    null,
  );
