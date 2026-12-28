// The corrections of our accounts about a difference with the partner (the contract's StudioCorrection; spec §16, §19;
// S12; F13; T1, T24, T34, T38 to T43; FQ127; ADR-077; docs/plans/stage-4-corrections.md section 3). One person proposes
// one of those the server offers, with what it would do, each sum worked out here; another approves exactly that
// (./correction-records.ts). None says that the partner moved money, or didn't: only its evidence does. An approved one
// says what our books take of it, and then the same words of the partner's about the same movement open no difference
// again (./differences.ts).

import type postgres from "postgres";
import { mayAdmit } from "../campaign-places.ts";
import { branchOf } from "../reservations.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros } from "../time/instants.ts";
import {
  decided,
  keepProposed,
  mayPropose,
  NOTHING_TO_CORRECT,
  proposalOf,
  standing,
  type Correcting,
  type CorrectionKind,
  type Effect,
  type HeldCorrection,
  type Named,
  type Offer,
  type Proposal,
  type Said,
} from "./correction-records.ts";
import type { DifferenceRead } from "./difference-reads.ts";
import type { HeldDifference, HeldSubject } from "./difference-subjects.ts";
import {
  addDifferenceStep,
  changeDifference,
  firstLeft,
  hasStated,
  heldMore,
  inDoubt,
  lacksIt,
  nothingElseCame,
  outdateProposed,
  settleDifference,
  waitsForDifferences,
} from "./differences.ts";
import type { InstructionTable } from "./instructions.ts";
import { post, postOutside } from "./journal.ts";
import { mayBeGone } from "./kept-ours.ts";
import { coversMore } from "./own-funds.ts";
import { payWith } from "./payment-word.ts";
import type { Partner } from "./payments.ts";
import { us, type Sql } from "./reads.ts";
import { reasonsOf, salesMoney, withReason, type Corrected, type SaleMoney } from "./shares.ts";

type Tx = postgres.TransactionSql;

/** What says which corrections `f` has, beside what's read of it (./difference-reads.ts). */
interface Facts extends Partner {
  readonly has_proof: boolean;
  /**
   * The order that a payment of another sum was asked for, while it still waits for one and no other may pay it; and while
   * its place may still be given, for one of a Plan d'offre (F13).
   */
  readonly order: Named | null;
  /** When the partner took the money of the payment it's about, as our books have it. */
  readonly taken_us: string | null;
  readonly waits_for: Correcting["waitsFor"];
  /** Whether another refund of the same debit is still owed: what left by mistake may then not be lost at all. */
  readonly owes_more: boolean;
  /** Whether the statement of its day has been compared: what a message or the partner's record says may change before. */
  readonly day_compared: boolean;
  /** Of money gone with no line: whether a refund or a payout that left before still waits for its answer. It may be its. */
  readonly on_its_way: boolean;
  /** The refund or the payout it's about. */
  readonly its: {
    readonly kind: InstructionTable;
    readonly id: string;
    readonly amount_xof: number;
    readonly confirmed: boolean;
    /** Whether the partner refused it for good. */
    readonly failed: boolean;
  } | null;
  readonly proposal: Proposal | null;
}
async function factsOf(tx: Tx, { id }: DifferenceRead, now: ServerNow): Promise<Facts> {
  // Its answer has come, and says another sum than ours: that one waits for people too, and not for a word.
  const answered = (row: Sql) => tx`(${row}.trouble IS NOT DISTINCT FROM 'mismatch' AND ${row}.ask_since IS NULL)`;
  const instruction = (table: InstructionTable) => tx`
    SELECT json_build_object(
             'kind', ${table}::text, 'id', i.id, 'amount_xof', i.amount_xof, 'confirmed', i.state = 'confirmed',
             'failed', EXISTS (SELECT 1 FROM app.${tx(`${table}_event`)} e
                               WHERE e.${tx(`${table}_id`)} = i.id AND e.kind = 'failed')) AS its
    FROM app.${tx(table)} i WHERE i.id = f.${tx(`${table}_id`)}`;
  // Asked about again, however it ended, or sent and not refused since; and not one the partner has nothing of, which waits
  // for the difference itself.
  const onItsWay = (table: InstructionTable) => tx`EXISTS (
    SELECT 1 FROM app.${tx(table)} i
    WHERE i.provider = f.provider AND i.environment = f.environment AND ${firstLeft(tx, table, tx`i`)} < f.day
      AND (i.ask_since IS NOT NULL
        OR (i.state IN ('submitted', 'exception') AND i.trouble IS DISTINCT FROM 'refused'))
      AND NOT ${answered(tx`i`)} AND NOT ${waitsForDifferences(tx, tx`i`)})`;
  // Money ours alone has gone can't wait for one that waits for what left with no line: that one waits for this money.
  const heldByNight = (
    table: InstructionTable,
    i: Sql,
  ) => tx`(${heldMore(tx)} > 0 AND ${waitsForDifferences(tx, i)} AND EXISTS (
    SELECT 1 FROM app.difference o WHERE o.provider = ${i}.provider AND o.environment = ${i}.environment
      AND o.movement = 'off_statement' AND o.settled_at IS NULL AND o.day > ${firstLeft(tx, table, i)}))`;
  const [facts] = await tx<Facts[]>`
    SELECT f.provider, f.environment, f.simulated,
           EXISTS (SELECT 1 FROM app.difference_proof x WHERE x.difference_id = f.id) AS has_proof,
           (SELECT json_build_object('id', o.id, 'reference', o.reference) FROM app.paid_order o
            WHERE o.id = p.order_id AND p.repeats IS NULL AND NOT p.for_another_shop AND o.state = 'open' AND o.paid_by IS NULL
              AND NOT EXISTS (SELECT 1 FROM app.payment x
                              WHERE x.order_id = o.id AND x.id <> p.id AND x.settled_at IS NULL)) AS order,
           (SELECT ${us(tx, tx`d.taken_at`)} FROM app.debit d WHERE d.id = p.debit_id) AS taken_us,
           coalesce(
             (SELECT json_build_object('kind', 'refund', 'id', r.id, 'reference', r.reference) FROM app.refund r
              WHERE r.debit_id = p.debit_id AND r.id IS DISTINCT FROM f.refund_id
                AND r.state IN ('due', 'submitted', 'exception')
                -- As mayBePaid says it (./refunds.ts).
                AND (r.ask_since IS NOT NULL OR (r.sent_at IS NOT NULL AND r.trouble IS DISTINCT FROM 'refused'))
                AND NOT ${answered(tx`r`)}
                -- One that waits for the very money this one is about can't be waited for (FQ128).
                AND (f.debt_id IS NULL OR r.waits_for IS DISTINCT FROM f.debt_id) AND NOT ${heldByNight("refund", tx`r`)}
              ORDER BY r.owed_since, r.id COLLATE "C" LIMIT 1),
             (SELECT json_build_object('kind', 'payout', 'id', x.id, 'reference', x.reference)
              FROM app.payout_line l JOIN app.payout x ON x.id = l.payout_id
              WHERE l.order_id = p.order_id AND l.pays AND x.state IN ('submitted', 'exception')
                AND NOT ${answered(tx`x`)} AND NOT ${heldByNight("payout", tx`x`)})) AS waits_for,
           EXISTS (SELECT 1 FROM app.refund r WHERE r.debit_id = p.debit_id AND r.id IS DISTINCT FROM f.refund_id
                     AND r.state IN ('due', 'submitted', 'exception')) AS owes_more,
           EXISTS (SELECT 1 FROM app.partner_statement s WHERE s.provider = f.provider AND s.environment = f.environment
                     AND s.day = f.day AND s.compared_at IS NOT NULL) AS day_compared,
           f.movement = 'off_statement' AND (${onItsWay("refund")} OR ${onItsWay("payout")}) AS on_its_way,
           i.its,
           ${proposalOf(tx, { difference: id })} AS proposal
    FROM app.difference f LEFT JOIN app.payment p ON p.id = f.payment_id
    LEFT JOIN LATERAL (${instruction("refund")} UNION ALL ${instruction("payout")}) i ON true
    WHERE f.id = ${id}
  `;
  if (facts === undefined) throw new Error("corrections: a difference went missing");
  const takenAt = fromMicros(facts.taken_us);
  if (facts.order === null || (takenAt !== null && (await mayAdmit(tx, facts.order.id, takenAt, now)))) return facts;
  return { ...facts, order: null };
}

/** Money that nothing of ours asked for: on a transfer that names nobody, or on no line. */
const isStray = (movement: DifferenceRead["movement"]): boolean => movement === "other" || movement === "off_statement";

/**
 * Which corrections a difference has, each with the sum it's about (docs/plans/stage-4-contract.md section 3). What left is
 * written off only if `may`: its statements have it all, our own movement beside it too, and no word of the partner's says
 * otherwise; or, with no line, once our books are known to miss it, and nothing of ours may still be it. What came in for
 * nothing of ours has no answer before `may` too, once nothing else explains it: an earlier one would close for good what
 * may be Mon Bro's own.
 */
function kindsOf(row: DifferenceRead, facts: Facts, may: boolean): readonly (readonly [CorrectionKind, number])[] {
  const { movement, direction, kind } = row;
  const [ours, theirs] = [row.ours_xof ?? 0, (row.partner_xof ?? 0) * (row.partner_times ?? 0)];
  const more = theirs - ours;
  if (movement === "payment" && row.ours_recorded === false)
    return facts.order !== null && row.give_back_xof !== null && more > 0 ? [["match_payment", theirs]] : [];
  if (!facts.day_compared) return [];
  const keeps = ["keep_ours", 0] as const;
  // Not less, but in parts, of one that still waits for its whole sum.
  if (more <= 0) return [keeps];
  if (movement === "taken_back") return [];
  // Money that came in for nothing of ours has no payer to give it back to: it's Mon Bro's own, all of it (FQ149); or our
  // side stands: our books have it already, by a payment it has under another name or money it had taken and puts back.
  if (direction === "in") {
    if (!isStray(movement)) return [];
    // More that comes later under one of its references isn't Mon Bro's by itself: that's another kind (0089).
    if (kind !== "partner_only") return [keeps];
    return may ? [keeps, ["own_money", more]] : [];
  }
  if (!may) return [keeps];
  // Money its buyer has by mistake and money still owed to them are settled together, not one written off.
  const owed = movement === "refund" && facts.owes_more;
  return [
    keeps,
    ...(kind === "twice" ? [] : [["partner_fee", more] as const]),
    ...(owed ? [] : [["loss", more] as const]),
  ];
}

/** What each would do. A sale is freed by any of them, unless something else is in doubt about what it's about. */
async function offersOf(tx: Tx, row: DifferenceRead, facts: Facts, now: ServerNow): Promise<readonly Offer[]> {
  const { its } = facts;
  /** Whether it's then confirmed, at our sum. */
  const confirms = its !== null && row.ours_recorded === false;
  const doubts = its === null ? [] : await inDoubt(tx, facts, its.kind, its.id);
  /** Whether nothing of it is in doubt after that one: our side kept answers for this difference's movements alone. */
  const clears = (kind: CorrectionKind) =>
    doubts.every(
      ({ reference, amountXof, certain }) =>
        kind === "keep_ours" &&
        certain &&
        (reference === row.provider_reference || (row.kind === "twice" && amountXof === row.partner_xof)),
    );
  const itself = { id: row.id, xof: (row.partner_xof ?? 0) * (row.partner_times ?? 0) };
  const mayWriteOff = async () =>
    doubts.length === 0 &&
    (await hasStated(tx, facts, row, its)) &&
    (row.movement !== "off_statement" || (!facts.on_its_way && (await lacksIt(tx, facts, itself)))) &&
    !(isStray(row.movement) && (await mayBeGone(tx, facts, { ...itself, day: row.day, movement: row.movement })));
  // Another of its movements may still be the money we asked for.
  const may = await (row.direction === "in" ? nothingElseCame(tx, facts) : mayWriteOff());
  const kinds = kindsOf(row, facts, may).filter(([kind]) => !confirms || clears(kind));
  const ends = confirms || its?.confirmed === true || its?.failed === true;
  const frees = new Map<boolean, Effect["frees"]>();
  for (const [kind] of kinds) {
    const then = { clears: clears(kind) && ends, confirms };
    if (!frees.has(then.clears)) frees.set(then.clears, await freed(tx, row, its, now, then));
  }
  const loss = kinds.find(([kind]) => kind === "loss");
  const uncovered = loss === undefined || its === null ? null : await uncoveredBy(tx, facts, its, loss[1]);
  return kinds.map(([kind, amount]) => ({
    kind,
    effect: {
      amount_xof: amount,
      refund_xof: kind === "match_payment" ? amount - (row.ours_xof ?? 0) : 0,
      shop_loses_xof: 0,
      shop_owes_xof: 0,
      lost_xof: kind === "loss" ? amount : 0,
      left_xof: 0,
      ...(kind === "match_payment" && facts.order !== null ? { order: facts.order } : {}),
      ...(confirms ? { confirms_xof: its.amount_xof } : {}),
      frees: (frees.get(clears(kind) && ends) ?? []).map((sale) =>
        kind === "loss" && sale.sale_id === uncovered
          ? { ...sale, still_held_by: withReason(sale.still_held_by, "loss_to_cover") }
          : sale,
      ),
    },
    // Our side needs the partner's written answer; so does money that no line of its says anything of (T34), and Mon Bro's
    // own needs what says where it came from.
    needs_proof: (kind === "keep_ours" || kind === "own_money" || row.movement === "off_statement") && !facts.has_proof,
  }));
}

/**
 * The sale whose own payment a refund written off for `xof` was of, when Mon Bro hasn't put enough at the partner to cover
 * that loss too: its share then waits for it (./own-funds.ts). None for a payout, whose loss is about no payment.
 */
async function uncoveredBy(
  tx: Tx,
  partner: Partner,
  its: NonNullable<Facts["its"]>,
  xof: number,
): Promise<string | null> {
  if (its.kind !== "refund" || (await coversMore(tx, partner, xof))) return null;
  const [sale] = await tx<{ id: string }[]>`
    SELECT o.id FROM app.refund r JOIN app.paid_order o ON o.paid_by = r.debit_id WHERE r.id = ${its.id}
  `;
  return sale?.id ?? null;
}

/** Each sale it holds, with what would still hold it once it's settled so. */
async function freed(
  tx: Tx,
  row: DifferenceRead,
  its: Facts["its"],
  now: ServerNow,
  then: Pick<Corrected, "clears" | "confirms">,
): Promise<Effect["frees"]> {
  if (row.blocks.length === 0) return [];
  const sales = await tx<(Pick<SaleMoney, "own_holds" | "shop_holds"> & { order_id: string })[]>`
    SELECT s.order_id, s.own_holds, s.shop_holds
    FROM (${salesMoney(tx, tx`o.id = ANY (${row.blocks.map(({ id }) => id)})`, now, {
      corrected: {
        id: row.id,
        refund_id: its?.kind === "refund" ? its.id : null,
        payout_id: its?.kind === "payout" ? its.id : null,
        ...then,
      },
    })}) s
  `;
  return row.blocks.map((sale) => {
    const money = sales.find((each) => each.order_id === sale.id);
    if (money === undefined) throw new Error("corrections: a sale it holds went missing");
    return {
      sale_id: sale.id,
      reference: sale.reference,
      branch: branchOf(sale),
      share_xof: sale.share_xof,
      still_held_by: reasonsOf([...money.own_holds, ...money.shop_holds]),
    };
  });
}

/** What two people may do about `row` at `now`. Nothing, once it's settled. */
export async function correcting(tx: Tx, row: DifferenceRead, now: ServerNow): Promise<Correcting> {
  if (row.settled_us !== null) return NOTHING_TO_CORRECT;
  const facts = await factsOf(tx, row, now);
  const offers = await offersOf(tx, row, facts, now);
  return {
    offers,
    waitsFor: offers.length === 0 ? null : facts.waits_for,
    proposed: standing(facts.proposal, offers),
  };
}

// ---- Proposed, then decided.

/**
 * Proposes the correction `kind` of a difference, as `now` offers it: its id, or none when it doesn't, when its proof is
 * missing, or while another waits. What the difference is about is locked, then itself, and the clock read after (T1). It moves nothing.
 */
export async function propose(
  tx: Tx,
  row: DifferenceRead,
  kind: CorrectionKind,
  by: Said,
  now: ServerNow,
): Promise<string | null> {
  const offer = mayPropose(await correcting(tx, row, now), kind);
  if (offer === null) return null;
  // One that no longer holds ends first.
  const version = row.version + (await outdateProposed(tx, row, now));
  const id = await keepProposed(tx, { difference: row.id }, offer, by, now);
  await addDifferenceStep(tx, row.id, { kind: "proposed", byOperator: by.operatorId, note: by.reason }, now);
  await changeDifference(tx, { id: row.id, version }, now, {});
  return id;
}

/** Another person's word on one, in its difference's history too. */
async function saysSo(
  tx: Tx,
  its: HeldCorrection,
  state: "approved" | "refused",
  { id }: HeldDifference,
  by: Said,
  now: ServerNow,
  stated?: boolean,
): Promise<void> {
  await decided(tx, its, state, by, now, stated);
  await addDifferenceStep(tx, id, { kind: state, byOperator: by.operatorId, note: by.reason }, now);
}

/** Refuses one: nothing moves, and another may be proposed. */
export async function refuse(
  tx: Tx,
  its: HeldCorrection,
  difference: HeldDifference,
  by: Said,
  now: ServerNow,
): Promise<void> {
  await saysSo(tx, its, "refused", difference, by, now);
  await changeDifference(tx, difference, now, {});
}

/**
 * Applies one that a second person approved, exactly as it was shown (T40, T43): what our books then take of the
 * partner's side is posted, once, and its difference is settled. `row` is that difference as it reads now, and `subject`
 * what it's about, locked.
 */
export async function approve(
  tx: Tx,
  its: HeldCorrection,
  row: DifferenceRead,
  { difference, subject }: { readonly difference: HeldDifference; readonly subject: HeldSubject },
  by: Said,
  now: ServerNow,
): Promise<void> {
  const facts = await factsOf(tx, row, now);
  const stated = row.direction === "out" && (await hasStated(tx, facts, row, facts.its));
  // The instruction moved the money, whatever sum the partner says: it's ours that's posted, at the partner's own moment.
  const movedAt = fromMicros(row.partner_us);
  if (row.ours_recorded === false && subject.confirmOurs !== undefined) {
    if (movedAt === null) throw new Error("corrections: money that moved did so at some moment");
    await subject.confirmOurs({ providerReference: row.provider_reference, effectiveAt: movedAt }, now);
  }
  const source = { id: its.id, happenedAt: now.epochMicroseconds };
  if (its.kind === "match_payment")
    await payWith(tx, row.payment?.id ?? "", { ...source, because: "amount_mismatch" }, now);
  else if (its.kind === "partner_fee")
    await postOutside(tx, difference, { kind: "partner_fee", amount: its.amount_xof }, source, now);
  else if (its.kind === "own_money")
    await postOutside(tx, difference, { kind: "own_money_in", amount: its.amount_xof }, source, now);
  else if (its.kind === "loss") {
    const event = { kind: "money_out_lost", amount: its.amount_xof } as const;
    // What a buyer had by the partner's mistake counts as given back to them (T39).
    const [given] = await tx<{ debit_id: string }[]>`
      SELECT debit_id FROM app.refund WHERE id = ${difference.refund_id}
    `;
    if (given === undefined) await postOutside(tx, difference, event, source, now);
    else await post(tx, given.debit_id, event, source, now);
  }
  await saysSo(tx, its, "approved", difference, by, now, stated);
  await settleDifference(tx, difference, "correction", now);
  await subject.corrected(now);
}
