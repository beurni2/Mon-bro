// The stock ledger (spec §9; T22, T23, T24; docs/plans/stage-1-stock.md): the one module that writes
// a branch's stock. A line (`app.branch_stock`) moves only through a movement (`app.stock_move`),
// written first, then applied, as the database's backstop requires (db/migrations/0011).
//
// A line is a branch's stock of one variant in one condition, new or used (ADR-052), so a used unit
// is never counted, offered or reserved as new.
//
// The lock order, for everything that moves stock, now and in later stages: T24's list with the
// catalog's variant before the stock (ADR-040) and the branch's registration between them (ADR-053),
// and Stage 2's request after the campaign (ADR-042; ./intents.ts `lockIntent`, slice 3), the offer
// after it (slice 4), and the reservation, purchase and pickup credential in participation's place:
//   1. campaign, then request (then offer);
//   2. the variants: shared by a branch's movement (so no merge runs under it), taken whole by a
//      merge (so no movement lands on a duplicate while its units move), several always in id order;
//   3. the branch's registrations (./branch-products.ts), in id order;
//   4. branch stock and pool, each line in branch, then variant, then condition order;
//   5. participation (a reservation, its purchase, its pickup credential), finance rows.
// The variant comes before its lines because a merge moves stock at every branch at once: with the
// variant held, a movement can't make a new line of the duplicate behind the merge's back, nor land
// on one the merge has emptied. "Id order" is code-point order, as JavaScript compares strings and as
// SQL's `COLLATE "C"` sorts, never the database's default collation. No external call happens while
// these locks are held (T24).
//
// Spec §9's physical exceptions (docs/plans/stage-2-stock-exceptions.md): a line's `uncovered` units are
// units its reservations and its plans' pools (./campaign-pool.ts) hold that the branch doesn't have, after a count or a
// discrepancy found fewer than were promised. On hand stays the physical count: on hand + uncovered =
// free + reserved + pooled, and free stock is zero while any unit is uncovered, so nothing new is
// allocated from the line. Units arriving, a reservation's release and a plan's units given back cover them
// first (`covering`). The movement that uncovers a line's first units opens its exception, with the reservations
// then reserved; the one that covers its last closes it (`move`; db/migrations/0028).

import type postgres from "postgres";
import { packCompared } from "./authz/prices.ts";
import { newId } from "./ids.ts";
import { jobDue } from "./jobs.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

/**
 * The most units a line holds (the database's check too): a receipt or a merge that would pass it is
 * refused, so two lines' sum never passes the integer columns' room.
 */
export const ON_HAND_MAX = 1_000_000_000;

export interface Counts {
  /** Physical units in the branch. */
  readonly on_hand: number;
  readonly free: number;
  readonly reserved: number;
  readonly pooled: number;
  /** Units promised (reserved or pooled) that the branch doesn't have: on hand + uncovered = free + reserved + pooled. */
  readonly uncovered: number;
}

/**
 * How `units` given back to a line, arriving or released, split: the line's uncovered units covered first,
 * then the rest as free stock (spec §9). Answers the free and uncovered deltas.
 */
export function covering(line: Counts, units: number): { readonly free: number; readonly uncovered: number } {
  const covered = Math.min(units, line.uncovered);
  return { free: units - covered, uncovered: -covered };
}

/** A unit's condition: a line, a movement and a registration name one (ADR-052). */
export type Condition = "new" | "used";

export interface Line extends Counts {
  readonly branchId: string;
  readonly variantId: string;
  readonly condition: Condition;
  /** 0 for a line no movement has made yet. */
  readonly version: number;
}

export interface VariantLock {
  readonly id: string;
  readonly label: string;
  readonly status: "active" | "merged" | "archived";
  readonly version: number;
}

/**
 * Locks the variants among `ids` that exist, one at a time in id order: shared for a branch's
 * movement, whole for a merge. The first lock of anything that moves stock.
 */
export async function lockVariants(
  tx: postgres.TransactionSql,
  ids: readonly string[],
  mode: "share" | "update",
): Promise<Map<string, VariantLock>> {
  const locked = new Map<string, VariantLock>();
  for (const id of [...new Set(ids)].sort()) {
    const rows =
      mode === "share"
        ? await tx<VariantLock[]>`SELECT id, label, status, version FROM app.variant WHERE id = ${id} FOR SHARE`
        : await tx<VariantLock[]>`SELECT id, label, status, version FROM app.variant WHERE id = ${id} FOR UPDATE`;
    const row = rows[0];
    if (row !== undefined) locked.set(id, row);
  }
  return locked;
}

/** What names a line: its branch, variant and condition. */
export interface LineKey {
  readonly branchId: string;
  readonly variantId: string;
  readonly condition: Condition;
}

const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** The order lines are locked in: by branch, then by variant, then by condition (new before used). */
export function lineOrder(a: LineKey, b: LineKey): number {
  return (
    byCodePoint(a.branchId, b.branchId) ||
    byCodePoint(a.variantId, b.variantId) ||
    byCodePoint(a.condition, b.condition)
  );
}

/**
 * Locks a branch's line of a variant in a condition, made empty at version 0 if it isn't there yet
 * (the database wants it moved before the commit: a refusal rolls it back with the rest). The
 * variant's lock comes first, and the branch and the variant must exist. A branch may hold a variant
 * new and used, each its own line (ADR-052; migration 0019 dropped Stage 1's two-column key).
 */
export async function lockLine(tx: postgres.TransactionSql, key: LineKey): Promise<Line> {
  const { branchId, variantId, condition } = key;
  // The line's key (branch, variant, condition) is the only one: a conflict means the line is there.
  await tx`
    INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, uncovered, version)
    VALUES (${branchId}, ${variantId}, ${condition}, 0, 0, 0, 0, 0, 0)
    ON CONFLICT DO NOTHING
  `;
  const [row] = await tx<(Counts & { version: number })[]>`
    SELECT on_hand, free, reserved, pooled, uncovered, version FROM app.branch_stock
    WHERE branch_id = ${branchId} AND variant_id = ${variantId} AND condition = ${condition}
    FOR UPDATE
  `;
  if (row === undefined) throw new Error("stock-ledger: a line made or found isn't there");
  return {
    branchId,
    variantId,
    condition,
    on_hand: row.on_hand,
    free: row.free,
    reserved: row.reserved,
    pooled: row.pooled,
    uncovered: row.uncovered,
    version: row.version,
  };
}

/**
 * Who recorded a movement: a branch's staff under a grant (for a handover, naming the reservation it hands
 * over: ./purchases.ts), Studio's operator for a merge, a buyer's reservation, whose reserve and release
 * record its buyer, on whose hold they act (./reservation-holds.ts), or a Plan d'offre, whose units set aside, given
 * back or held for one of its buyers, by the reservation named, record who published it (./campaign-pool.ts).
 */
export type Recorder =
  | {
      readonly source: "branch";
      readonly personId: string;
      readonly grantId: string;
      readonly reservationId?: string;
    }
  | { readonly source: "studio"; readonly operatorId: string; readonly mergeId: string }
  | { readonly source: "reservation"; readonly buyerId: string; readonly reservationId: string }
  | {
      readonly source: "campaign";
      readonly personId: string;
      readonly campaignId: string;
      readonly reservationId?: string;
    };

export type Reason =
  | "received"
  | "shelf_sale"
  | "count"
  | "discrepancy"
  | "merge_out"
  | "merge_in"
  | "reserve"
  | "release"
  | "handover"
  | "pool"
  | "unpool"
  | "allot";

/** The person a movement records: the staff member, the operator, the reservation's buyer, or who published the plan. */
function recorderId(recorder: Recorder): string {
  if (recorder.source === "branch" || recorder.source === "campaign") return recorder.personId;
  return recorder.source === "studio" ? recorder.operatorId : recorder.buyerId;
}

export interface Movement {
  readonly id: string;
  readonly reason: Reason;
  readonly delta: Counts;
  readonly after: Counts;
  readonly versionAfter: number;
  readonly recordedUs: bigint;
}

/**
 * Records one movement of `line` by `delta` and applies it, at `now` (sampled after the locks): the
 * movement first, then the line to its next version, as the database requires. A movement that uncovers
 * the line's first units opens its exception, naming the reservations of the line then reserved (spec §9:
 * "snapshot the affected customers"); one that covers its last closes it. The caller has checked that
 * nothing goes below zero and that free stock is zero while units are uncovered; the database refuses
 * either anyway. One that brings free units back to a line sold out may make its price count again: the
 * worker looks for the alerts it reaches (./price-alert-jobs.ts), by a job of this movement alone, so no
 * other command waits on it.
 */
export async function move(
  tx: postgres.TransactionSql,
  line: Line,
  movement: {
    readonly reason: Reason;
    readonly delta: Counts;
    readonly note?: string | undefined;
    readonly recorder: Recorder;
    /**
     * The command's Idempotency-Key (T22); none for a release at a reservation's deadline, made once by its state,
     * nor for units that leave a plan's pool, once each by what the plan still keeps.
     */
    readonly key: string | null;
    readonly requestId: string;
    readonly now: ServerNow;
  },
): Promise<{ readonly movement: Movement; readonly line: Line }> {
  const { delta, recorder } = movement;
  const after: Counts = {
    on_hand: line.on_hand + delta.on_hand,
    free: line.free + delta.free,
    reserved: line.reserved + delta.reserved,
    pooled: line.pooled + delta.pooled,
    uncovered: line.uncovered + delta.uncovered,
  };
  const versionAfter = line.version + 1;
  const id = newId("smv");
  const at = pgInstant(movement.now.epochMicroseconds);
  await tx`
    INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                reserved_delta, pooled_delta, uncovered_delta, on_hand_after, free_after, reserved_after,
                                pooled_after, uncovered_after, version_after, note, source, recorder_id, grant_id,
                                merge_id, reservation_id, campaign_id, idempotency_key, request_id, recorded_at)
    VALUES (${id}, ${line.branchId}, ${line.variantId}, ${line.condition}, ${movement.reason}, ${delta.on_hand},
            ${delta.free}, ${delta.reserved}, ${delta.pooled}, ${delta.uncovered}, ${after.on_hand}, ${after.free},
            ${after.reserved}, ${after.pooled}, ${after.uncovered}, ${versionAfter}, ${movement.note ?? null},
            ${recorder.source}, ${recorderId(recorder)},
            ${recorder.source === "branch" ? recorder.grantId : null},
            ${recorder.source === "studio" ? recorder.mergeId : null},
            ${"reservationId" in recorder ? (recorder.reservationId ?? null) : null},
            ${recorder.source === "campaign" ? recorder.campaignId : null}, ${movement.key}, ${movement.requestId}, ${at})
  `;
  await tx`
    UPDATE app.branch_stock
    SET on_hand = ${after.on_hand}, free = ${after.free}, reserved = ${after.reserved}, pooled = ${after.pooled},
        uncovered = ${after.uncovered}, version = ${versionAfter}, updated_at = ${at}
    WHERE branch_id = ${line.branchId} AND variant_id = ${line.variantId} AND condition = ${line.condition}
  `;
  if (line.uncovered === 0 && after.uncovered > 0) {
    // Under the line's lock, no reservation of the line changes its state (each release takes it first).
    const exceptionId = newId("sxc");
    await tx`
      INSERT INTO app.stock_exception (id, branch_id, variant_id, condition, opened_by, opened_at)
      VALUES (${exceptionId}, ${line.branchId}, ${line.variantId}, ${line.condition}, ${id}, ${at})
    `;
    await tx`
      INSERT INTO app.stock_exception_reservation (exception_id, reservation_id)
      SELECT ${exceptionId}, r.id FROM app.reservation r
      WHERE r.branch_id = ${line.branchId} AND r.variant_id = ${line.variantId} AND r.condition = ${line.condition}
        AND r.state = 'reserved'
    `;
  } else if (line.uncovered > 0 && after.uncovered === 0) {
    const closed = await tx`
      UPDATE app.stock_exception SET closed_by = ${id}, closed_at = ${at}
      WHERE branch_id = ${line.branchId} AND variant_id = ${line.variantId} AND condition = ${line.condition}
        AND closed_at IS NULL
    `;
    if (closed.count !== 1) throw new Error("stock-ledger: a line with uncovered units had no open exception");
  }
  if (line.condition === "new" && line.free === 0 && after.free > 0) {
    // Asked of the pack, not of its price: one confirmed at this instant isn't there to read yet.
    const compared = await tx`SELECT 1 WHERE ${packCompared(tx, tx`${line.variantId}`)}`;
    if (compared.length > 0) await jobDue(tx, "stock_move.match", id, newId("job"), movement.now);
  }
  return {
    movement: {
      id,
      reason: movement.reason,
      delta,
      after,
      versionAfter,
      recordedUs: movement.now.epochMicroseconds,
    },
    line: { ...line, ...after, version: versionAfter },
  };
}

/**
 * Whether a movement of the line's units on hand landed after `version`, or `version` is newer than the
 * line's: a count started at `version` would overwrite it (T22). A reservation's reserve or release, and a plan's three
 * movements, move no unit on hand, so a count started before one still counts what's there.
 */
export async function movedOnHandSince(tx: postgres.TransactionSql, line: Line, version: number): Promise<boolean> {
  if (version > line.version) return true;
  const rows = await tx`
    SELECT 1 FROM app.stock_move
    WHERE branch_id = ${line.branchId} AND variant_id = ${line.variantId} AND condition = ${line.condition}
      AND reason NOT IN ('reserve', 'release', 'pool', 'unpool', 'allot')
      AND version_after > ${version}
    LIMIT 1
  `;
  return rows.length > 0;
}

/** Whether a count was recorded on the line after `version` (a queued movement mustn't land behind one). */
export async function countedSince(tx: postgres.TransactionSql, line: Line, version: number): Promise<boolean> {
  const rows = await tx`
    SELECT 1 FROM app.stock_move
    WHERE branch_id = ${line.branchId} AND variant_id = ${line.variantId} AND condition = ${line.condition}
      AND reason = 'count'
      AND version_after > ${version}
    LIMIT 1
  `;
  return rows.length > 0;
}
