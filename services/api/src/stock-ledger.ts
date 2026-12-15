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

import type postgres from "postgres";
import { newId } from "./ids.ts";
import type { ServerNow } from "./time/clock.ts";
import { pgInstant } from "./time/instants.ts";

/**
 * The most units a line holds (the database's check too): a receipt or a merge that would pass it is
 * refused, so two lines' sum never passes the integer columns' room.
 */
export const ON_HAND_MAX = 1_000_000_000;

export interface Counts {
  readonly on_hand: number;
  readonly free: number;
  readonly reserved: number;
  readonly pooled: number;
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
    INSERT INTO app.branch_stock (branch_id, variant_id, condition, on_hand, free, reserved, pooled, version)
    VALUES (${branchId}, ${variantId}, ${condition}, 0, 0, 0, 0, 0)
    ON CONFLICT DO NOTHING
  `;
  const [row] = await tx<(Counts & { version: number })[]>`
    SELECT on_hand, free, reserved, pooled, version FROM app.branch_stock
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
    version: row.version,
  };
}

/**
 * Who recorded a movement: a branch's staff under a grant, Studio's operator for a merge, or a buyer's
 * reservation, whose reserve and release record its buyer, on whose hold they act (./reservation-holds.ts).
 */
export type Recorder =
  | { readonly source: "branch"; readonly personId: string; readonly grantId: string }
  | { readonly source: "studio"; readonly operatorId: string; readonly mergeId: string }
  | { readonly source: "reservation"; readonly buyerId: string; readonly reservationId: string };

export type Reason =
  "received" | "shelf_sale" | "count" | "discrepancy" | "merge_out" | "merge_in" | "reserve" | "release";

/** The person a movement records: the staff member, the operator, or the reservation's buyer. */
function recorderId(recorder: Recorder): string {
  if (recorder.source === "branch") return recorder.personId;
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
 * movement first, then the line to its next version, as the database requires. The caller has
 * checked that nothing goes below zero; the database refuses it anyway.
 */
export async function move(
  tx: postgres.TransactionSql,
  line: Line,
  movement: {
    readonly reason: Reason;
    readonly delta: Counts;
    readonly note?: string | undefined;
    readonly recorder: Recorder;
    /** The command's Idempotency-Key (T22); none for a release at a reservation's deadline, made once by its state. */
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
  };
  const versionAfter = line.version + 1;
  const id = newId("smv");
  const at = pgInstant(movement.now.epochMicroseconds);
  await tx`
    INSERT INTO app.stock_move (id, branch_id, variant_id, condition, reason, on_hand_delta, free_delta,
                                reserved_delta, pooled_delta, on_hand_after, free_after, reserved_after, pooled_after,
                                version_after, note, source, recorder_id, grant_id, merge_id, reservation_id,
                                idempotency_key, request_id, recorded_at)
    VALUES (${id}, ${line.branchId}, ${line.variantId}, ${line.condition}, ${movement.reason}, ${delta.on_hand},
            ${delta.free},
            ${delta.reserved}, ${delta.pooled}, ${after.on_hand}, ${after.free}, ${after.reserved},
            ${after.pooled}, ${versionAfter}, ${movement.note ?? null}, ${recorder.source}, ${recorderId(recorder)},
            ${recorder.source === "branch" ? recorder.grantId : null},
            ${recorder.source === "studio" ? recorder.mergeId : null},
            ${recorder.source === "reservation" ? recorder.reservationId : null}, ${movement.key},
            ${movement.requestId}, ${at})
  `;
  await tx`
    UPDATE app.branch_stock
    SET on_hand = ${after.on_hand}, free = ${after.free}, reserved = ${after.reserved}, pooled = ${after.pooled},
        version = ${versionAfter}, updated_at = ${at}
    WHERE branch_id = ${line.branchId} AND variant_id = ${line.variantId} AND condition = ${line.condition}
  `;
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
 * line's: a count started at `version` would overwrite it (T22). A reservation's reserve or release moves
 * no unit on hand, so a count started before it still counts what's there.
 */
export async function movedOnHandSince(tx: postgres.TransactionSql, line: Line, version: number): Promise<boolean> {
  if (version > line.version) return true;
  const rows = await tx`
    SELECT 1 FROM app.stock_move
    WHERE branch_id = ${line.branchId} AND variant_id = ${line.variantId} AND condition = ${line.condition}
      AND reason NOT IN ('reserve', 'release')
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
