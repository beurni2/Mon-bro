// The corrections of our accounts about a difference with the partner (the contract's StudioCorrection; spec §16, §19;
// S12; F13; T1, T24, T34, T38 to T43; FQ127; ADR-077; docs/plans/stage-4-corrections.md section 3). One person proposes
// one of those the server offers, with what it would do, each sum worked out here; another approves exactly that. None
// says that the partner moved money, or didn't: only its evidence does. An approved one says what our books take of it,
// and then the same words of the partner's about the same movement open no difference again (./differences.ts).
//
// What a correction would do is worked out at each read. One proposed before something changed it no longer holds: it reads
// `outdated`, and whoever comes next writes so.

import { isDeepStrictEqual } from "node:util";
import type postgres from "postgres";
import type { Actor } from "../authz/actor.ts";
import { decide } from "../authz/decide.ts";
import { newId } from "../ids.ts";
import { drawReference, REFERENCE_DRAWS } from "../intents.ts";
import { operatorOf } from "../operators.ts";
import { branchOf } from "../reservations.ts";
import type { ServerNow } from "../time/clock.ts";
import { fromMicros, pgInstant } from "../time/instants.ts";
import type { DifferenceRead } from "./difference-reads.ts";
import { KIND_OF, type HeldDifference, type HeldSubject } from "./difference-subjects.ts";
import {
  addDifferenceStep,
  changeDifference,
  hasStated,
  inDoubt,
  outdateProposed,
  settleDifference,
} from "./differences.ts";
import type { InstructionTable } from "./instructions.ts";
import { post, postOutside } from "./journal.ts";
import { payWith } from "./payment-word.ts";
import type { Partner } from "./payments.ts";
import { instantOf, us, type Sql } from "./reads.ts";
import { reasonsOf, salesMoney, type Corrected, type HoldReason, type SaleMoney } from "./shares.ts";

type Tx = postgres.TransactionSql;

/** Those of a difference (the contract's CorrectionKind; `shop_bears` is a case's). */
export type CorrectionKind = "keep_ours" | "match_payment" | "partner_fee" | "loss";

interface Named {
  readonly id: string;
  readonly reference: string;
}
/** What one would do (the contract's CorrectionEffect). A type alias: it's kept as JSON. */
type Effect = Readonly<
  Record<"amount_xof" | "refund_xof" | "shop_loses_xof" | "shop_owes_xof" | "lost_xof" | "left_xof", number>
> & {
  readonly order?: Named;
  /** Of a refund or a payout still waiting: the sum it's then confirmed for, ours. */
  readonly confirms_xof?: number;
  readonly frees: readonly {
    readonly sale_id: string;
    readonly reference: string;
    readonly branch: ReturnType<typeof branchOf>;
    readonly share_xof: number;
    readonly still_held_by: readonly HoldReason[];
  }[];
};
interface Offer {
  readonly kind: CorrectionKind;
  readonly effect: Effect;
  readonly needs_proof: boolean;
}

/** What two people may do about a difference now. */
export interface Correcting {
  /** Each correction there is for it, whatever else is still waited for. */
  readonly offers: readonly Offer[];
  /** Another refund or payout of the same sale, on its way: its word comes first (ADR-077). */
  readonly waitsFor: (Named & { readonly kind: "refund" | "payout" }) | null;
  /** The one proposed that would still do what was shown then, and what holds the sales it frees by now. */
  readonly proposed: { readonly id: string; readonly effect: Effect } | null;
}

/** What says which corrections `f` has, beside what's read of it (./difference-reads.ts). */
interface Facts extends Partner {
  readonly has_proof: boolean;
  /** The order that a payment of another sum was asked for, while it still waits for one and no other may pay it. */
  readonly order: Named | null;
  readonly waits_for: Correcting["waitsFor"];
  /** Whether another refund of the same debit is still owed: what left by mistake may then not be lost at all. */
  readonly owes_more: boolean;
  /** Whether the statement of its day has been compared: what a message or the partner's record says may change before. */
  readonly day_compared: boolean;
  /** The refund or the payout it's about. */
  readonly its: {
    readonly kind: InstructionTable;
    readonly id: string;
    readonly amount_xof: number;
    readonly confirmed: boolean;
    /** Whether the partner refused it for good. */
    readonly failed: boolean;
  } | null;
  readonly proposal: { readonly id: string; readonly kind: CorrectionKind; readonly effect: Effect } | null;
}
async function factsOf(tx: Tx, { id }: DifferenceRead): Promise<Facts> {
  // Its answer has come, and says another sum than ours: that one waits for people too, and not for a word.
  const answered = (row: Sql) => tx`(${row}.trouble IS NOT DISTINCT FROM 'mismatch' AND ${row}.ask_since IS NULL)`;
  const instruction = (table: InstructionTable) => tx`
    SELECT json_build_object(
             'kind', ${table}::text, 'id', i.id, 'amount_xof', i.amount_xof, 'confirmed', i.state = 'confirmed',
             'failed', EXISTS (SELECT 1 FROM app.${tx(`${table}_event`)} e
                               WHERE e.${tx(`${table}_id`)} = i.id AND e.kind = 'failed')) AS its
    FROM app.${tx(table)} i WHERE i.id = f.${tx(`${table}_id`)}`;
  const [facts] = await tx<Facts[]>`
    SELECT f.provider, f.environment, f.simulated,
           EXISTS (SELECT 1 FROM app.difference_proof x WHERE x.difference_id = f.id) AS has_proof,
           (SELECT json_build_object('id', o.id, 'reference', o.reference) FROM app.paid_order o
            WHERE o.id = p.order_id AND p.repeats IS NULL AND o.state = 'open' AND o.paid_by IS NULL
              AND NOT EXISTS (SELECT 1 FROM app.payment x
                              WHERE x.order_id = o.id AND x.id <> p.id AND x.settled_at IS NULL)) AS order,
           coalesce(
             (SELECT json_build_object('kind', 'refund', 'id', r.id, 'reference', r.reference) FROM app.refund r
              WHERE r.debit_id = p.debit_id AND r.id IS DISTINCT FROM f.refund_id
                AND r.state IN ('due', 'submitted', 'exception')
                -- As mayBePaid says it (./refunds.ts).
                AND (r.ask_since IS NOT NULL OR (NOT r.to_send AND r.trouble IS DISTINCT FROM 'refused'))
                AND NOT ${answered(tx`r`)}
              ORDER BY r.owed_since, r.id COLLATE "C" LIMIT 1),
             (SELECT json_build_object('kind', 'payout', 'id', x.id, 'reference', x.reference)
              FROM app.payout_line l JOIN app.payout x ON x.id = l.payout_id
              WHERE l.order_id = p.order_id AND l.pays AND x.state IN ('submitted', 'exception')
                AND NOT ${answered(tx`x`)})) AS waits_for,
           EXISTS (SELECT 1 FROM app.refund r WHERE r.debit_id = p.debit_id AND r.id IS DISTINCT FROM f.refund_id
                     AND r.state IN ('due', 'submitted', 'exception')) AS owes_more,
           EXISTS (SELECT 1 FROM app.partner_statement s WHERE s.provider = f.provider AND s.environment = f.environment
                     AND s.day = f.day AND s.compared_at IS NOT NULL) AS day_compared,
           i.its,
           (SELECT json_build_object('id', c.id, 'kind', c.kind, 'effect', c.effect) FROM app.correction c
            WHERE c.difference_id = f.id AND c.state = 'proposed') AS proposal
    FROM app.difference f LEFT JOIN app.payment p ON p.id = f.payment_id
    LEFT JOIN LATERAL (${instruction("refund")} UNION ALL ${instruction("payout")}) i ON true
    WHERE f.id = ${id}
  `;
  if (facts === undefined) throw new Error("corrections: a difference went missing");
  return facts;
}

/**
 * Which corrections a difference has, each with the sum it's about (docs/plans/stage-4-contract.md section 3). What left is
 * written off only if `mayWriteOff`: its statements have it all, our own movement beside it too, and no word of the
 * partner's says otherwise.
 */
function kindsOf(
  row: DifferenceRead,
  facts: Facts,
  mayWriteOff: boolean,
): readonly (readonly [CorrectionKind, number])[] {
  const { movement, direction, kind } = row;
  const [ours, theirs] = [row.ours_xof ?? 0, (row.partner_xof ?? 0) * (row.partner_times ?? 0)];
  const more = theirs - ours;
  if (movement === "payment" && row.ours_recorded === false)
    return facts.order !== null && row.give_back_xof !== null && more > 0 ? [["match_payment", theirs]] : [];
  if (!facts.day_compared) return [];
  const keeps = ["keep_ours", 0] as const;
  // Not less, but in parts, of one that still waits for its whole sum.
  if (more <= 0) return [keeps];
  if (direction === "in" || movement === "taken_back") return [];
  if (!mayWriteOff) return [keeps];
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
  const mayWriteOff = doubts.length === 0 && (await hasStated(tx, facts, row, KIND_OF[row.movement], its));
  // Another of its movements may still be the money we asked for.
  const kinds = kindsOf(row, facts, mayWriteOff).filter(([kind]) => !confirms || clears(kind));
  const ends = confirms || its?.confirmed === true || its?.failed === true;
  const frees = new Map<boolean, Effect["frees"]>();
  for (const [kind] of kinds) {
    const then = { clears: clears(kind) && ends, confirms };
    if (!frees.has(then.clears)) frees.set(then.clears, await freed(tx, row, its, now, then));
  }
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
      frees: frees.get(clears(kind) && ends) ?? [],
    },
    needs_proof: kind === "keep_ours" && !facts.has_proof,
  }));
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
      id: row.id,
      refund_id: its?.kind === "refund" ? its.id : null,
      payout_id: its?.kind === "payout" ? its.id : null,
      ...then,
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
  if (row.settled_us !== null) return { offers: [], waitsFor: null, proposed: null };
  const facts = await factsOf(tx, row);
  const offers = await offersOf(tx, row, facts, now);
  const { proposal } = facts;
  const same = offers.find(({ kind }) => kind === proposal?.kind);
  return {
    offers,
    waitsFor: offers.length === 0 ? null : facts.waits_for,
    proposed:
      proposal !== null && same !== undefined && doesWhatWasShown(same.effect, proposal.effect)
        ? { id: proposal.id, effect: same.effect }
        : null,
  };
}

/**
 * Whether what one would do now is what was shown when it was proposed: the same sums, order and sales. A sale that something
 * else holds since, such as its payment being asked about again, is freed no more than was said; one that something no longer
 * holds would be, so that's another effect.
 */
function doesWhatWasShown(now: Effect, then: Effect): boolean {
  const asThen = now.frees.map((sale, at) => {
    const held = then.frees[at]?.still_held_by ?? [];
    return held.every((reason) => sale.still_held_by.includes(reason)) ? { ...sale, still_held_by: held } : sale;
  });
  return isDeepStrictEqual({ ...now, frees: asThen }, then);
}

/** Whether someone who reads corrections may approve one of `authorId`'s: another person may (FQ127). */
export const mayApprove = (actor: Actor, authorId: string, now: ServerNow): boolean =>
  decide(actor, { action: "correction.approve", authorId }, now).allowed;

// ---- As Studio reads them.

interface Row {
  readonly id: string;
  readonly reference: string;
  readonly simulated: boolean;
  readonly difference_id: string;
  readonly kind: CorrectionKind;
  readonly effect: Effect;
  readonly state: "proposed" | "approved" | "refused" | "outdated";
  readonly reason: string;
  readonly by_operator: string;
  readonly by_name: string | null;
  readonly proposed_us: string;
  readonly decided_by: string | null;
  readonly decided_name: string | null;
  readonly decided_us: string | null;
  readonly decision_note: string | null;
  readonly version: number;
}
/**
 * Every one proposed about a difference, the last first (the contract's StudioCorrection), as `viewer` reads them: the one
 * that waits with what holds its sales now.
 */
export async function correctionsOf(
  tx: Tx,
  differenceId: string,
  { proposed, waitsFor }: Correcting,
  viewer: Actor,
  now: ServerNow,
): Promise<readonly Record<string, unknown>[]> {
  const rows = await tx<Row[]>`
    SELECT c.id, c.reference, f.simulated, c.difference_id, c.kind, c.effect, c.state, c.reason, c.by_operator,
           u.display_name AS by_name, ${us(tx, tx`c.proposed_at`)} AS proposed_us, c.decided_by,
           d.display_name AS decided_name, ${us(tx, tx`c.decided_at`)} AS decided_us, c.decision_note, c.version
    FROM app.correction c JOIN app.difference f ON f.id = c.difference_id JOIN app.app_user u ON u.id = c.by_operator
    LEFT JOIN app.app_user d ON d.id = c.decided_by
    WHERE c.difference_id = ${differenceId} ORDER BY c.proposed_at DESC, c.id COLLATE "C" DESC
  `;
  return rows.map((row) => {
    const waits = row.id === proposed?.id;
    return {
      id: row.id,
      reference: row.reference,
      simulated: row.simulated,
      difference_id: row.difference_id,
      kind: row.kind,
      effect: waits ? proposed.effect : row.effect,
      state: row.state === "proposed" && !waits ? "outdated" : row.state,
      reason: row.reason,
      by: operatorOf(row.by_operator, row.by_name),
      proposed_at: instantOf(row.proposed_us),
      ...(row.decided_by === null || row.decided_us === null || row.decision_note === null
        ? {}
        : {
            decided_by: operatorOf(row.decided_by, row.decided_name),
            decided_at: instantOf(row.decided_us),
            decision_note: row.decision_note,
          }),
      can_approve: waits && waitsFor === null && mayApprove(viewer, row.by_operator, now),
      version: row.version,
    };
  });
}

// ---- Proposed, then decided.

/** Who says so, and why. */
interface Said {
  readonly operatorId: string;
  readonly reason: string;
}

/**
 * Proposes the correction `kind` of a difference, as `now` offers it: false when it doesn't, when its proof is missing, or
 * while another waits. What the difference is about is locked, then itself, and the clock read after (T1). It moves nothing.
 */
export async function propose(
  tx: Tx,
  row: DifferenceRead,
  kind: CorrectionKind,
  by: Said,
  now: ServerNow,
): Promise<{ readonly id: string } | null> {
  const { offers, waitsFor, proposed } = await correcting(tx, row, now);
  const offer = offers.find((each) => each.kind === kind);
  if (offer === undefined || offer.needs_proof || waitsFor !== null || proposed !== null) return null;
  // One that no longer holds ends first.
  const version = row.version + (await outdateProposed(tx, row, now));
  const id = newId("cor");
  const at = pgInstant(now.epochMicroseconds);
  let made = 0;
  for (let draw = 0; draw < REFERENCE_DRAWS && made === 0; draw += 1)
    ({ count: made } = await tx`
      INSERT INTO app.correction ${tx({
        id,
        reference: drawReference(),
        difference_id: row.id,
        kind,
        amount_xof: offer.effect.amount_xof,
        effect: tx.json(offer.effect),
        state: "proposed",
        reason: by.reason,
        by_operator: by.operatorId,
        proposed_at: at,
        updated_at: at,
        version: 1,
      })} ON CONFLICT (reference) DO NOTHING
    `);
  if (made === 0) throw new Error("corrections: no free reference after every draw");
  await addDifferenceStep(tx, row.id, { kind: "proposed", byOperator: by.operatorId, note: by.reason }, now);
  await changeDifference(tx, { id: row.id, version }, now, {});
  return { id };
}

/** A correction, locked after its difference (ADR-077). */
export interface HeldCorrection {
  readonly id: string;
  readonly difference_id: string;
  readonly state: Row["state"];
  readonly kind: CorrectionKind;
  readonly amount_xof: number;
  readonly by_operator: string;
  readonly version: number;
}
export async function lockCorrection(tx: Tx, id: string): Promise<HeldCorrection | undefined> {
  const [row] = await tx<HeldCorrection[]>`
    SELECT id, difference_id, state, kind, amount_xof::float8 AS amount_xof, by_operator, version
    FROM app.correction WHERE id = ${id} FOR UPDATE
  `;
  return row;
}
/** The difference one is about; none for one that doesn't exist. */
export async function correctedDifference(tx: Tx, id: string): Promise<string | undefined> {
  const [row] = await tx<{ difference_id: string }[]>`SELECT difference_id FROM app.correction WHERE id = ${id}`;
  return row?.difference_id;
}

async function decided(
  tx: Tx,
  its: HeldCorrection,
  state: "approved" | "refused",
  by: Said,
  now: ServerNow,
  stated: boolean | null = null,
): Promise<void> {
  const at = pgInstant(now.epochMicroseconds);
  const moved = await tx`
    UPDATE app.correction SET state = ${state}, decided_by = ${by.operatorId}, decided_at = ${at},
           decision_note = ${by.reason}, stated = ${stated}, updated_at = ${at}, version = version + 1
    WHERE id = ${its.id} AND version = ${its.version}
  `;
  if (moved.count !== 1) throw new Error("corrections: the correction moved since it was read");
  await addDifferenceStep(tx, its.difference_id, { kind: state, byOperator: by.operatorId, note: by.reason }, now);
}

/** Refuses one: nothing moves, and another may be proposed. */
export async function refuse(
  tx: Tx,
  its: HeldCorrection,
  difference: HeldDifference,
  by: Said,
  now: ServerNow,
): Promise<void> {
  await decided(tx, its, "refused", by, now);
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
  const facts = await factsOf(tx, row);
  const stated = row.direction === "out" && (await hasStated(tx, facts, row, KIND_OF[row.movement], facts.its));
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
  else if (its.kind === "loss") {
    const event = { kind: "money_out_lost", amount: its.amount_xof } as const;
    // What a buyer had by the partner's mistake counts as given back to them (T39).
    const [given] = await tx<{ debit_id: string }[]>`
      SELECT debit_id FROM app.refund WHERE id = ${difference.refund_id}
    `;
    if (given === undefined) await postOutside(tx, difference, event, source, now);
    else await post(tx, given.debit_id, event, source, now);
  }
  await decided(tx, its, "approved", by, now, stated);
  await settleDifference(tx, difference, "correction", now);
  await subject.corrected(now);
}
